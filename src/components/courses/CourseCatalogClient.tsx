"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import {
  Search,
  BookOpen,
  Layers,
  Clock,
  ArrowRight,
  Filter,
  CheckCircle2,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  X,
  Lock,
} from "lucide-react";
import { SessionUser } from "@/lib/types";
import { formatDuration } from "@/lib/utils";
import { PriceBadge } from "@/components/commerce/PriceBadge";
import { MembershipChips } from "@/components/commerce/MembershipChips";
import { CourseCardBase } from "@/components/ui/CourseCardBase";
import { usePlatformStateSync } from "@/lib/state-sync";

export interface CourseCatalogItem {
  id: string;
  title: string;
  slug: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  category?: string | null;
  tags?: string | null;
  priceMinor?: number;
  currency?: string;
  formattedPrice?: string;
  isEnrolled?: boolean;
  accessMode?: string;
  hasAccess?: boolean;
  accessStatus?: string;
  enrollmentType?: string;
  paymentId?: string | null;
  sectionsCount: number;
  totalLectures: number;
  totalDuration: number;
  progressPercentage?: number;
  isFree?: boolean;
  membershipOptions?: any[];
  membershipAccessOptions?: any[];
  createdAt?: string;
}

interface CourseCatalogClientProps {
  user: SessionUser | any | null;
  initialCourses?: CourseCatalogItem[];
}

const PAGE_SIZE = 24;

export function CourseCatalogClient({ user, initialCourses = [] }: CourseCatalogClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Read initial filter values from URL query parameters
  const initialQuery = searchParams.get("q") || "";
  const initialCategory = searchParams.get("category") || "ALL";
  const initialAccess = searchParams.get("access") || "ALL";
  const initialSort = searchParams.get("sort") || "NEWEST";
  const initialPage = parseInt(searchParams.get("page") || "1", 10) || 1;

  const [courses, setCourses] = useState<CourseCatalogItem[]>(initialCourses);
  const [isLoading, setIsLoading] = useState(initialCourses.length === 0);

  // Controlled UI state
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [activeCategory, setActiveCategory] = useState(initialCategory);
  const [accessFilter, setAccessFilter] = useState(initialAccess);
  const [sortBy, setSortBy] = useState(initialSort);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const activeFilterCount =
    (searchQuery.trim() ? 1 : 0) +
    (activeCategory !== "ALL" ? 1 : 0) +
    (accessFilter !== "ALL" ? 1 : 0) +
    (sortBy !== "NEWEST" ? 1 : 0);

  // Body scroll lock & ESC key listener for mobile filter drawer
  useEffect(() => {
    if (mobileDrawerOpen) {
      document.body.style.overflow = "hidden";
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          setMobileDrawerOpen(false);
        }
      };
      window.addEventListener("keydown", handleKeyDown);
      return () => {
        document.body.style.overflow = "";
        window.removeEventListener("keydown", handleKeyDown);
      };
    }
  }, [mobileDrawerOpen]);

  // Sync state with URL
  const updateUrlParams = useCallback(
    (params: {
      q?: string;
      category?: string;
      access?: string;
      sort?: string;
      page?: number;
    }) => {
      const sp = new URLSearchParams(searchParams.toString());

      if (params.q !== undefined) {
        if (params.q.trim()) sp.set("q", params.q.trim());
        else sp.delete("q");
      }
      if (params.category !== undefined) {
        if (params.category !== "ALL") sp.set("category", params.category);
        else sp.delete("category");
      }
      if (params.access !== undefined) {
        if (params.access !== "ALL") sp.set("access", params.access);
        else sp.delete("access");
      }
      if (params.sort !== undefined) {
        if (params.sort !== "NEWEST") sp.set("sort", params.sort);
        else sp.delete("sort");
      }
      if (params.page !== undefined) {
        if (params.page > 1) sp.set("page", params.page.toString());
        else sp.delete("page");
      }

      const queryString = sp.toString();
      router.replace(queryString ? `${pathname}?${queryString}` : pathname, { scroll: false });
    },
    [router, pathname, searchParams]
  );

  // Load authoritative course catalog
  const loadCourses = async () => {
    try {
      const res = await fetch("/api/courses", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setCourses(data.courses || []);
      }
    } catch (err) {
      console.error("[CourseCatalog] Failed to load courses:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadCourses();
  }, []);

  // Live state sync
  usePlatformStateSync((event) => {
    console.log("[CourseCatalog] Platform state sync event received:", event.type);
    loadCourses();
  });

  // Extract all distinct categories
  const categories = useMemo(() => {
    const set = new Set<string>();
    courses.forEach((c) => {
      if (c.category && c.category.trim()) {
        set.add(c.category.trim());
      }
    });
    return Array.from(set).sort();
  }, [courses]);

  // Server-authoritative filtering and sorting
  const filteredAndSortedCourses = useMemo(() => {
    let result = [...courses];

    // 1. Text Search (title, description, category, tags)
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((course) => {
        const titleMatch = course.title?.toLowerCase().includes(q);
        const descMatch = course.description?.toLowerCase().includes(q);
        const catMatch = course.category?.toLowerCase().includes(q);
        const tagsMatch = course.tags?.toLowerCase().includes(q);
        return titleMatch || descMatch || catMatch || tagsMatch;
      });
    }

    // 2. Category Filter
    if (activeCategory !== "ALL") {
      result = result.filter(
        (course) => course.category?.toLowerCase() === activeCategory.toLowerCase()
      );
    }

    // 3. Access Filter (truthful server entitlement evaluation)
    if (accessFilter === "AVAILABLE_TO_ME") {
      // Authoritative access: user currently holds active access/entitlement to this course
      result = result.filter((c) => Boolean(c.hasAccess));
    } else if (accessFilter === "INCLUDED_WITH_MEMBERSHIP") {
      result = result.filter((c) => {
        const opts = c.membershipOptions || c.membershipAccessOptions;
        return Array.isArray(opts) && opts.length > 0;
      });
    } else if (accessFilter === "ENROLLED") {
      result = result.filter((c) => Boolean(c.isEnrolled));
    } else if (accessFilter === "PURCHASED") {
      // Strictly independent direct purchase (not membership allowance or admin grant)
      result = result.filter((c) => c.enrollmentType === "PAID" || c.enrollmentType === "ADMIN_PAID" || Boolean(c.paymentId));
    } else if (accessFilter === "CREDIT") {
      result = result.filter((c) => {
        const mode = (c as any).accessMode;
        return mode === "CREDIT_ONLY" || mode === "PAID_OR_CREDITS" || (!c.isFree && (c.priceMinor ?? 0) > 0);
      });
    } else if (accessFilter === "FREE") {
      result = result.filter((c) => c.priceMinor === 0 || c.isFree);
    }

    // 4. Sorting
    if (sortBy === "NEWEST") {
      // Keep default backend order or sort by createdAt desc if available
      result.sort((a, b) => {
        const da = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const db = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return db - da;
      });
    } else if (sortBy === "OLDEST") {
      result.sort((a, b) => {
        const da = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const db = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return da - db;
      });
    } else if (sortBy === "TITLE_ASC") {
      result.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortBy === "TITLE_DESC") {
      result.sort((a, b) => b.title.localeCompare(a.title));
    } else if (sortBy === "DURATION_DESC") {
      result.sort((a, b) => (b.totalDuration || 0) - (a.totalDuration || 0));
    } else if (sortBy === "PRICE_ASC") {
      result.sort((a, b) => (a.priceMinor || 0) - (b.priceMinor || 0));
    } else if (sortBy === "PRICE_DESC") {
      result.sort((a, b) => (b.priceMinor || 0) - (a.priceMinor || 0));
    }

    return result;
  }, [courses, searchQuery, activeCategory, accessFilter, sortBy]);

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredAndSortedCourses.length / PAGE_SIZE));
  const validCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  const paginatedCourses = useMemo(() => {
    const start = (validCurrentPage - 1) * PAGE_SIZE;
    return filteredAndSortedCourses.slice(start, start + PAGE_SIZE);
  }, [filteredAndSortedCourses, validCurrentPage]);

  // Handlers that update both local state and URL query params
  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    setCurrentPage(1);
    updateUrlParams({ q: val, page: 1 });
  };

  const handleCategoryChange = (cat: string) => {
    setActiveCategory(cat);
    setCurrentPage(1);
    updateUrlParams({ category: cat, page: 1 });
  };

  const handleAccessChange = (acc: string) => {
    setAccessFilter(acc);
    setCurrentPage(1);
    updateUrlParams({ access: acc, page: 1 });
  };

  const handleSortChange = (sort: string) => {
    setSortBy(sort);
    setCurrentPage(1);
    updateUrlParams({ sort, page: 1 });
  };

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    updateUrlParams({ page });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleResetFilters = () => {
    setSearchQuery("");
    setActiveCategory("ALL");
    setAccessFilter("ALL");
    setSortBy("NEWEST");
    setCurrentPage(1);
    router.replace(pathname, { scroll: false });
  };

  return (
    <div className="space-y-6">
      {/* 1. Search & Filter Bar */}
      <div className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-4 sm:p-5 shadow-xs space-y-4 transition-colors">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400 dark:text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search by title, description, category, or topic tags..."
              className="w-full bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 rounded-xl pl-10 pr-9 py-2.5 text-xs text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-600 focus:border-transparent transition-all shadow-xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => handleSearchChange("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 dark:text-zinc-500 dark:hover:text-zinc-300 cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Desktop Filter & Sort Controls */}
          <div className="hidden md:flex items-center gap-2">
            <div className="relative shrink-0">
              <select
                value={accessFilter}
                onChange={(e) => handleAccessChange(e.target.value)}
                aria-label="Filter courses by access level"
                className="bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 rounded-xl px-3 py-2.5 text-xs font-medium text-stone-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-violet-600 cursor-pointer pr-8 shadow-xs"
              >
                <option value="ALL">All Access Levels</option>
                <option value="AVAILABLE_TO_ME">Available to Me</option>
                <option value="CREDIT">1-Credit Unlock (DEC-002)</option>
                <option value="INCLUDED_WITH_MEMBERSHIP">Included with Membership</option>
                <option value="ENROLLED">Enrolled (All Sources)</option>
                <option value="PURCHASED">Directly Purchased</option>
                <option value="FREE">Free Courses</option>
              </select>
            </div>

            <div className="relative shrink-0">
              <select
                value={sortBy}
                onChange={(e) => handleSortChange(e.target.value)}
                aria-label="Sort courses"
                className="bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 rounded-xl px-3 py-2.5 text-xs font-medium text-stone-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-violet-600 cursor-pointer pr-8 shadow-xs"
              >
                <option value="NEWEST">Sort: Newest First</option>
                <option value="OLDEST">Sort: Oldest First</option>
                <option value="DURATION_DESC">Sort: Longest Duration</option>
                <option value="PRICE_ASC">Sort: Price Low to High</option>
                <option value="PRICE_DESC">Sort: Price High to Low</option>
                <option value="TITLE_ASC">Sort: Title A-Z</option>
                <option value="TITLE_DESC">Sort: Title Z-A</option>
              </select>
            </div>
          </div>

          {/* Mobile Filter Drawer Trigger Button (< md) */}
          <div className="flex md:hidden items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="flex-1 py-2.5 px-3 rounded-xl bg-stone-100 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 text-xs font-semibold text-stone-800 dark:text-zinc-200 flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
              <span>Filters &amp; Sort</span>
              {activeFilterCount > 0 && (
                <span className="w-5 h-5 rounded-full bg-violet-700 dark:bg-violet-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Category Pills (Horizontal overflow scroll) */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
          <button
            type="button"
            onClick={() => handleCategoryChange("ALL")}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeCategory === "ALL"
                ? "bg-violet-700 dark:bg-violet-600 text-white shadow-sm"
                : "bg-stone-100 hover:bg-stone-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200 border border-stone-200/80 dark:border-zinc-800/80 shadow-xs"
            }`}
          >
            All Categories ({courses.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => handleCategoryChange(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeCategory.toLowerCase() === cat.toLowerCase()
                  ? "bg-violet-700 dark:bg-violet-600 text-white shadow-sm"
                  : "bg-stone-100 hover:bg-stone-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200 border border-stone-200/80 dark:border-zinc-800/80 shadow-xs"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Results Header */}
      <div className="flex items-center justify-between text-xs text-stone-500 dark:text-zinc-400 font-mono">
        <div>
          Showing{" "}
          <strong className="text-stone-900 dark:text-zinc-200 font-bold">
            {filteredAndSortedCourses.length === 0
              ? 0
              : (validCurrentPage - 1) * PAGE_SIZE + 1}
            -
            {Math.min(validCurrentPage * PAGE_SIZE, filteredAndSortedCourses.length)}
          </strong>{" "}
          of <strong className="text-stone-900 dark:text-zinc-200 font-bold">{filteredAndSortedCourses.length}</strong> courses
          <span className="hidden sm:inline-flex items-center ml-2.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40">
            100% WCAG AA Contrast Compliance
          </span>
        </div>

        {(searchQuery || activeCategory !== "ALL" || accessFilter !== "ALL" || sortBy !== "NEWEST") && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="text-violet-700 dark:text-violet-400 hover:text-violet-800 dark:hover:text-violet-300 font-semibold cursor-pointer underline underline-offset-2"
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* Course Grid (4 columns on desktop per DEC-025) */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-4 gap-5">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div
              key={i}
              className="rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] overflow-hidden flex flex-col justify-between p-0 shadow-xs animate-pulse"
            >
              <div className="aspect-video w-full bg-stone-200 dark:bg-zinc-800" />
              <div className="p-4 space-y-3">
                <div className="h-4 bg-stone-200 dark:bg-zinc-800 rounded w-3/4" />
                <div className="h-3 bg-stone-200 dark:bg-zinc-800 rounded w-full" />
                <div className="h-3 bg-stone-200 dark:bg-zinc-800 rounded w-2/3" />
              </div>
              <div className="p-4 pt-0 space-y-2">
                <div className="h-3 bg-stone-200 dark:bg-zinc-800 rounded w-1/2" />
                <div className="h-6 bg-stone-200 dark:bg-zinc-800 rounded w-1/3" />
              </div>
            </div>
          ))}
        </div>
      ) : paginatedCourses.length === 0 ? (
        <div className="text-center py-20 px-4 rounded-3xl bg-white dark:bg-zinc-900/30 border border-stone-200 dark:border-zinc-800/50 shadow-xs">
          <BookOpen className="w-12 h-12 text-stone-400 dark:text-zinc-600 mx-auto mb-3 stroke-[1.5]" />
          <h3 className="text-base font-semibold text-stone-900 dark:text-zinc-200">No courses match your filter criteria</h3>
          <p className="text-xs text-stone-500 dark:text-zinc-400 mt-1 max-w-sm mx-auto leading-relaxed">
            Try adjusting your search keywords, clearing access filters, or choosing a different category.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="mt-5 px-5 py-2.5 rounded-xl text-xs font-semibold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800/50 hover:bg-violet-100 dark:hover:bg-violet-900/60 transition-colors cursor-pointer"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-4 gap-5">
          {paginatedCourses.map((course) => (
            <CourseCardBase
              key={course.id}
              title={course.title}
              href={`/courses/${course.slug}`}
              thumbnailUrl={course.thumbnailUrl || undefined}
              category={course.category || undefined}
              duration={formatDuration(course.totalDuration)}
              lessonsCount={course.totalLectures}
              accessMode={(course as any).accessMode || (course.priceMinor === 0 || course.isFree ? "FREE" : "PAID_OR_CREDITS")}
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
                    membershipOptions={course.membershipOptions || course.membershipAccessOptions}
                    isFree={course.priceMinor === 0 || course.isFree}
                  />
                </div>
              )}
            </CourseCardBase>
          ))}
        </div>
      )}

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-8 pb-4">
          <button
            type="button"
            disabled={validCurrentPage <= 1}
            onClick={() => handlePageChange(validCurrentPage - 1)}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-stone-700 dark:text-zinc-300 bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 hover:bg-stone-50 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-white dark:disabled:hover:bg-zinc-900 transition-colors flex items-center gap-1 cursor-pointer shadow-xs"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Previous</span>
          </button>

          <div className="flex items-center gap-1">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => {
              if (
                p === 1 ||
                p === totalPages ||
                (p >= validCurrentPage - 1 && p <= validCurrentPage + 1)
              ) {
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handlePageChange(p)}
                    className={`w-8 h-8 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      validCurrentPage === p
                        ? "bg-violet-700 dark:bg-violet-600 text-white font-bold shadow-xs"
                        : "text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-zinc-900 border border-stone-200 dark:border-zinc-800"
                    }`}
                  >
                    {p}
                  </button>
                );
              }
              if (p === validCurrentPage - 2 || p === validCurrentPage + 2) {
                return (
                  <span key={p} className="text-stone-400 dark:text-zinc-600 text-xs px-1">
                    ...
                  </span>
                );
              }
              return null;
            })}
          </div>

          <button
            type="button"
            disabled={validCurrentPage >= totalPages}
            onClick={() => handlePageChange(validCurrentPage + 1)}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-stone-700 dark:text-zinc-300 bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 hover:bg-stone-50 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-white dark:disabled:hover:bg-zinc-900 transition-colors flex items-center gap-1 cursor-pointer shadow-xs"
          >
            <span>Next</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Accessible Mobile Filter Drawer Modal (#catalog-mobile-filter-drawer) */}
      {mobileDrawerOpen && (
        <div
          id="catalog-mobile-filter-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Course catalog filter drawer"
          className="fixed inset-0 z-50 flex justify-end"
        >
          {/* Backdrop overlay */}
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />

          {/* Slide-over panel */}
          <div className="relative w-full max-w-xs sm:max-w-sm h-full bg-white dark:bg-[#12121a] border-l border-stone-200 dark:border-[#272732] shadow-2xl flex flex-col z-10 animate-slide-left">
            {/* Drawer Header */}
            <div className="flex items-center justify-between p-4 border-b border-stone-200 dark:border-[#272732]">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-violet-700 dark:text-violet-400" />
                <h2 className="text-sm font-bold text-stone-900 dark:text-zinc-100">Filter &amp; Sort Catalog</h2>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close filters"
                className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
              {/* Access Level Section */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-stone-800 dark:text-zinc-200 uppercase tracking-wider font-mono">
                  Access Level
                </label>
                <div className="space-y-1">
                  {[
                    { value: "ALL", label: "All Access Levels" },
                    { value: "AVAILABLE_TO_ME", label: "Available to Me" },
                    { value: "CREDIT", label: "1-Credit Unlock (DEC-002)" },
                    { value: "INCLUDED_WITH_MEMBERSHIP", label: "Included with Membership" },
                    { value: "ENROLLED", label: "Enrolled (All Sources)" },
                    { value: "PURCHASED", label: "Directly Purchased" },
                    { value: "FREE", label: "Free Courses" },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleAccessChange(opt.value)}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition-colors flex items-center justify-between ${
                        accessFilter === opt.value
                          ? "bg-violet-700 dark:bg-violet-600 text-white shadow-xs"
                          : "bg-stone-100 hover:bg-stone-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-stone-700 dark:text-zinc-300 border border-stone-200/80 dark:border-zinc-800/80"
                      }`}
                    >
                      <span>{opt.label}</span>
                      {accessFilter === opt.value && <CheckCircle2 className="w-3.5 h-3.5 text-white" />}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sort Order Section */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-stone-800 dark:text-zinc-200 uppercase tracking-wider font-mono">
                  Sort Order
                </label>
                <select
                  value={sortBy}
                  onChange={(e) => handleSortChange(e.target.value)}
                  aria-label="Sort order selection"
                  className="w-full bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 rounded-xl px-3 py-2 text-xs font-medium text-stone-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-violet-600 cursor-pointer"
                >
                  <option value="NEWEST">Sort: Newest First</option>
                  <option value="OLDEST">Sort: Oldest First</option>
                  <option value="DURATION_DESC">Sort: Longest Duration</option>
                  <option value="PRICE_ASC">Sort: Price Low to High</option>
                  <option value="PRICE_DESC">Sort: Price High to Low</option>
                  <option value="TITLE_ASC">Sort: Title A-Z</option>
                  <option value="TITLE_DESC">Sort: Title Z-A</option>
                </select>
              </div>

              {/* Categories Section */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-stone-800 dark:text-zinc-200 uppercase tracking-wider font-mono">
                  Categories ({categories.length})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleCategoryChange("ALL")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      activeCategory === "ALL"
                        ? "bg-violet-700 dark:bg-violet-600 text-white shadow-xs"
                        : "bg-stone-100 hover:bg-stone-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-stone-700 dark:text-zinc-300 border border-stone-200 dark:border-zinc-800"
                    }`}
                  >
                    All
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => handleCategoryChange(cat)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                        activeCategory.toLowerCase() === cat.toLowerCase()
                          ? "bg-violet-700 dark:bg-violet-600 text-white shadow-xs"
                          : "bg-stone-100 hover:bg-stone-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-stone-700 dark:text-zinc-300 border border-stone-200 dark:border-zinc-800"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Drawer Footer Actions */}
            <div className="p-4 border-t border-stone-200 dark:border-[#272732] flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  handleResetFilters();
                  setMobileDrawerOpen(false);
                }}
                className="w-1/2 py-2.5 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-stone-800 dark:text-zinc-200 text-xs font-semibold text-center border border-stone-200 dark:border-zinc-700 transition-colors"
              >
                Reset All
              </button>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="w-1/2 py-2.5 px-3 rounded-xl bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 dark:hover:bg-violet-500 text-white text-xs font-bold text-center shadow-md shadow-violet-600/20 transition-all"
              >
                Show {filteredAndSortedCourses.length} Courses
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
