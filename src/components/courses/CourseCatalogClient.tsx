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
      <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search by title, description, category, or topic tags..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-10 pr-9 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => handleSearchChange("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Access Filter Select */}
          <div className="flex items-center gap-2">
            <div className="relative shrink-0">
              <select
                value={accessFilter}
                onChange={(e) => handleAccessChange(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs text-zinc-200 focus:outline-none focus:border-violet-500 cursor-pointer pr-8"
              >
                <option value="ALL">All Access Levels</option>
                <option value="AVAILABLE_TO_ME">Available to Me</option>
                <option value="INCLUDED_WITH_MEMBERSHIP">Included with Membership</option>
                <option value="ENROLLED">Enrolled (All Sources)</option>
                <option value="PURCHASED">Directly Purchased</option>
                <option value="FREE">Free Courses</option>
              </select>
            </div>

            {/* Sort Select */}
            <div className="relative shrink-0">
              <select
                value={sortBy}
                onChange={(e) => handleSortChange(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs text-zinc-200 focus:outline-none focus:border-violet-500 cursor-pointer pr-8"
              >
                <option value="NEWEST">Sort: Newest First</option>
                <option value="OLDEST">Sort: Oldest First</option>
                <option value="TITLE_ASC">Sort: Title A-Z</option>
                <option value="TITLE_DESC">Sort: Title Z-A</option>
              </select>
            </div>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
          <button
            type="button"
            onClick={() => handleCategoryChange("ALL")}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeCategory === "ALL"
                ? "bg-violet-600 text-white shadow-sm"
                : "bg-zinc-950 text-zinc-400 hover:text-zinc-200 border border-zinc-800/80"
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
                  ? "bg-violet-600 text-white shadow-sm"
                  : "bg-zinc-950 text-zinc-400 hover:text-zinc-200 border border-zinc-800/80"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Results Header */}
      <div className="flex items-center justify-between text-xs text-zinc-400 font-mono">
        <div>
          Showing{" "}
          <strong className="text-zinc-200">
            {filteredAndSortedCourses.length === 0
              ? 0
              : (validCurrentPage - 1) * PAGE_SIZE + 1}
            -
            {Math.min(validCurrentPage * PAGE_SIZE, filteredAndSortedCourses.length)}
          </strong>{" "}
          of <strong className="text-zinc-200">{filteredAndSortedCourses.length}</strong> courses
        </div>

        {(searchQuery || activeCategory !== "ALL" || accessFilter !== "ALL" || sortBy !== "NEWEST") && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="text-violet-400 hover:text-violet-300 font-semibold cursor-pointer underline underline-offset-2"
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* Course Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-5">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div
              key={i}
              className="h-80 rounded-2xl bg-zinc-900/60 border border-zinc-800/80 animate-pulse"
            />
          ))}
        </div>
      ) : paginatedCourses.length === 0 ? (
        <div className="text-center py-20 px-4 rounded-3xl bg-zinc-900/30 border border-zinc-800/50">
          <BookOpen className="w-12 h-12 text-zinc-600 mx-auto mb-3 stroke-[1.5]" />
          <h3 className="text-base font-semibold text-zinc-200">No courses match your filter criteria</h3>
          <p className="text-xs text-zinc-400 mt-1 max-w-sm mx-auto leading-relaxed">
            Try adjusting your search keywords, clearing access filters, or choosing a different category.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="mt-5 px-5 py-2.5 rounded-xl text-xs font-semibold text-violet-300 bg-violet-950/60 border border-violet-800/50 hover:bg-violet-900/60 transition-colors cursor-pointer"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-5">
          {paginatedCourses.map((course) => (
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
                    membershipOptions={course.membershipOptions || course.membershipAccessOptions}
                    isFree={course.priceMinor === 0 || course.isFree}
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
      )}

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-8 pb-4">
          <button
            type="button"
            disabled={validCurrentPage <= 1}
            onClick={() => handlePageChange(validCurrentPage - 1)}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-zinc-300 bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-zinc-900 transition-colors flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Previous</span>
          </button>

          <div className="flex items-center gap-1">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => {
              // Show first, last, and window around current page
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
                        ? "bg-violet-600 text-white font-bold"
                        : "text-zinc-400 hover:text-white hover:bg-zinc-900 border border-zinc-800"
                    }`}
                  >
                    {p}
                  </button>
                );
              }
              if (p === validCurrentPage - 2 || p === validCurrentPage + 2) {
                return (
                  <span key={p} className="text-zinc-600 text-xs px-1">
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
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-zinc-300 bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-zinc-900 transition-colors flex items-center gap-1 cursor-pointer"
          >
            <span>Next</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
