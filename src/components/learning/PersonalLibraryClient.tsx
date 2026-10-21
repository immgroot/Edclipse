"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Search,
  BookOpen,
  Play,
  Clock,
  ArrowRight,
  CheckCircle2,
  Layers,
  SlidersHorizontal,
  ArrowUpDown,
  X,
  Compass,
} from "lucide-react";
import { SessionUser } from "@/lib/types";
import { formatDuration } from "@/lib/utils";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { CourseCardSkeleton } from "@/components/ui/Skeleton";

interface CourseTagItem {
  id: string;
  name: string;
  slug: string;
}

interface EnrolledCourseItem {
  id: string;
  title: string;
  slug: string;
  description?: string;
  thumbnailUrl?: string;
  category?: string;
  courseTags?: CourseTagItem[];
  isEnrolled?: boolean;
  sectionsCount: number;
  totalLectures: number;
  totalDuration: number;
  completedLectures: number;
  progressPercentage: number;
  lastWatchedLecture?: {
    id: string;
    title: string;
    currentPosition: number;
    duration: number;
  } | null;
  updatedAt?: string;
}

type FilterTab = "ALL" | "IN_PROGRESS" | "COMPLETED" | "NOT_STARTED";
type SortOption = "recent" | "title_asc" | "title_desc" | "progress_desc" | "progress_asc";

export function PersonalLibraryClient({ user }: { user: SessionUser | null }) {
  const [courses, setCourses] = useState<EnrolledCourseItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("ALL");
  const [sortBy, setSortBy] = useState<SortOption>("recent");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedTagSlug, setSelectedTagSlug] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [availableCategories, setAvailableCategories] = useState<string[]>([]);
  const [availableTags, setAvailableTags] = useState<CourseTagItem[]>([]);

  // Preload metadata (categories & tags) once on mount
  useEffect(() => {
    async function loadMetadata() {
      try {
        const res = await fetch("/api/courses?enrolledOnly=true&limit=100", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          const list: EnrolledCourseItem[] = data.courses || [];
          const catSet = new Set<string>();
          const tagMap = new Map<string, CourseTagItem>();
          list.forEach((c) => {
            if (c.category?.trim()) catSet.add(c.category.trim());
            c.courseTags?.forEach((t) => {
              if (t.slug && !tagMap.has(t.slug)) tagMap.set(t.slug, t);
            });
          });
          setAvailableCategories(Array.from(catSet).sort());
          setAvailableTags(Array.from(tagMap.values()).sort((a, b) => a.name.localeCompare(b.name)));
        }
      } catch (err) {
        console.error("Failed to load library metadata:", err);
      }
    }
    loadMetadata();
  }, []);

  // Debounce search query changes
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Fetch page 1 when query, tab, sort, category, or tag changes
  useEffect(() => {
    let isCancelled = false;

    async function fetchFilteredLibrary() {
      setIsLoading(true);
      setPage(1);

      try {
        const params = new URLSearchParams({
          enrolledOnly: "true",
          page: "1",
          limit: "12",
        });

        if (debouncedQuery.trim()) params.set("q", debouncedQuery.trim());
        if (activeTab !== "ALL") params.set("status", activeTab);
        if (sortBy) params.set("sort", sortBy);
        if (selectedCategory) params.set("category", selectedCategory);
        if (selectedTagSlug) params.set("tag", selectedTagSlug);

        const res = await fetch(`/api/courses?${params.toString()}`, { cache: "no-store" });
        if (res.ok && !isCancelled) {
          const data = await res.json();
          const enrolledList: EnrolledCourseItem[] = (data.courses || []).filter((c: any) => c.isEnrolled);
          setCourses(enrolledList);
          setTotal(data.total ?? enrolledList.length);
          setHasMore(Boolean(data.hasMore));
        }
      } catch (err) {
        console.error("Failed to fetch library page 1:", err);
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    fetchFilteredLibrary();

    return () => {
      isCancelled = true;
    };
  }, [debouncedQuery, activeTab, sortBy, selectedCategory, selectedTagSlug]);

  // Handle Load More
  async function handleLoadMore() {
    if (isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);

    const nextPage = page + 1;
    try {
      const params = new URLSearchParams({
        enrolledOnly: "true",
        page: nextPage.toString(),
        limit: "12",
      });

      if (debouncedQuery.trim()) params.set("q", debouncedQuery.trim());
      if (activeTab !== "ALL") params.set("status", activeTab);
      if (sortBy) params.set("sort", sortBy);
      if (selectedCategory) params.set("category", selectedCategory);
      if (selectedTagSlug) params.set("tag", selectedTagSlug);

      const res = await fetch(`/api/courses?${params.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const enrolledList: EnrolledCourseItem[] = (data.courses || []).filter((c: any) => c.isEnrolled);
        setCourses((prev) => [...prev, ...enrolledList]);
        setPage(nextPage);
        setTotal(data.total ?? total);
        setHasMore(Boolean(data.hasMore));
      }
    } catch (err) {
      console.error("Failed to load more courses:", err);
    } finally {
      setIsLoadingMore(false);
    }
  }

  const filteredAndSortedCourses = courses;
  const categories = availableCategories;
  const tags = availableTags;

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-12 bg-stone-200 dark:bg-zinc-900 rounded-2xl animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          <CourseCardSkeleton />
          <CourseCardSkeleton />
          <CourseCardSkeleton />
          <CourseCardSkeleton />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Control Bar: Search, Status Tabs, Sorting & Filters */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] space-y-4 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Search Box */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400 dark:text-zinc-400" />
            <input
              type="text"
              placeholder="Search your library by title, topic, or tag..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 focus:border-violet-500 rounded-xl pl-10 pr-9 py-2.5 text-xs text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-violet-500 transition-all shadow-inner"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:text-zinc-500 dark:hover:text-zinc-300 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Status Filter Tabs */}
          <div className="flex items-center gap-1 bg-stone-100 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 p-1 rounded-xl overflow-x-auto no-scrollbar shrink-0">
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
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === tab.id
                    ? "bg-violet-600 text-white shadow-xs"
                    : "text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200"
                }`}
              >
                {activeTab === tab.id ? `${tab.label} (${total})` : tab.label}
              </button>
            ))}
          </div>

          {/* Sort Dropdown & Filter Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 rounded-xl px-2.5 py-1.5 text-xs text-stone-700 dark:text-zinc-300">
              <ArrowUpDown className="w-3.5 h-3.5 text-stone-400 dark:text-zinc-400" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="bg-transparent text-xs text-stone-900 dark:text-zinc-200 focus:outline-none cursor-pointer"
              >
                <option value="recent">Recently Active</option>
                <option value="title_asc">Title (A to Z)</option>
                <option value="title_desc">Title (Z to A)</option>
                <option value="progress_desc">Progress (High to Low)</option>
                <option value="progress_asc">Progress (Low to High)</option>
              </select>
            </div>

            {(categories.length > 0 || tags.length > 0) && (
              <button
                type="button"
                onClick={() => setShowFilters((prev) => !prev)}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  showFilters || selectedCategory || selectedTagSlug
                    ? "bg-violet-100 dark:bg-violet-950/60 border-violet-300 dark:border-violet-800 text-violet-800 dark:text-violet-300"
                    : "bg-white dark:bg-zinc-950 border-stone-200 dark:border-zinc-800 text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200"
                }`}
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

        {/* Collapsible Category & Tag Filter Drawer */}
        {showFilters && (categories.length > 0 || tags.length > 0) && (
          <div className="pt-3 border-t border-stone-200 dark:border-zinc-800 flex flex-wrap items-center gap-3 animate-fade-in text-xs">
            {categories.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-stone-500 dark:text-zinc-500 font-mono text-[11px] uppercase">Category:</span>
                <select
                  value={selectedCategory || "ALL"}
                  onChange={(e) => setSelectedCategory(e.target.value === "ALL" ? null : e.target.value)}
                  className="bg-white dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 rounded-lg px-2.5 py-1 text-xs text-stone-800 dark:text-zinc-200 focus:outline-none focus:border-violet-500 cursor-pointer"
                >
                  <option value="ALL">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {tags.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-stone-500 dark:text-zinc-500 font-mono text-[11px] uppercase">Topic:</span>
                <select
                  value={selectedTagSlug || "ALL"}
                  onChange={(e) => setSelectedTagSlug(e.target.value === "ALL" ? null : e.target.value)}
                  className="bg-white dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 rounded-lg px-2.5 py-1 text-xs text-stone-800 dark:text-zinc-200 focus:outline-none focus:border-violet-500 cursor-pointer"
                >
                  <option value="ALL">All Topics</option>
                  {tags.map((t) => (
                    <option key={t.id} value={t.slug}>
                      #{t.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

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
      </div>

      {/* Course Cards Grid */}
      {filteredAndSortedCourses.length === 0 ? (
        <div className="text-center py-20 bg-white dark:bg-zinc-900/40 border border-stone-200 dark:border-zinc-800 rounded-2xl p-8 max-w-md mx-auto shadow-xs">
          <BookOpen className="w-12 h-12 text-stone-400 dark:text-zinc-600 mx-auto mb-3" />
          <h4 className="text-base font-semibold text-stone-900 dark:text-zinc-200">
            {searchQuery || activeTab !== "ALL" || selectedCategory || selectedTagSlug
              ? "No courses match your library filters"
              : "Your Library is Empty"}
          </h4>
          <p className="text-xs text-stone-500 dark:text-zinc-400 mt-1 max-w-sm mx-auto leading-relaxed">
            {searchQuery || activeTab !== "ALL" || selectedCategory || selectedTagSlug
              ? "Try adjusting your search terms, status tabs, or topic filters."
              : "You are not enrolled in any courses yet. Explore our curriculum to begin learning."}
          </p>
          {searchQuery || activeTab !== "ALL" || selectedCategory || selectedTagSlug ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setActiveTab("ALL");
                setSelectedCategory(null);
                setSelectedTagSlug(null);
              }}
              className="mt-4 px-4 py-2 bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-800 dark:text-zinc-200 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
            >
              Reset Filters
            </button>
          ) : (
            <Link
              href="/"
              className="btn-specular mt-5 inline-flex items-center gap-1.5 px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-semibold shadow-md shadow-violet-900/30 transition-colors"
            >
              <Compass className="w-4 h-4" />
              <span>Browse Catalog</span>
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filteredAndSortedCourses.map((course) => {
            const hasStarted = course.progressPercentage > 0;
            const isCompleted = course.progressPercentage >= 100;

            return (
              <div
                key={course.id}
                className="group flex flex-col bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] hover:border-violet-300 dark:hover:border-zinc-700 rounded-2xl overflow-hidden shadow-xs hover:shadow-xl transition-all duration-200 hover:-translate-y-1"
              >
                {/* Thumbnail */}
                <Link
                  href={`/courses/${course.slug}`}
                  className="block relative aspect-video w-full bg-stone-900 dark:bg-zinc-950 overflow-hidden cursor-pointer"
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

                  {course.category && (
                    <div className="absolute top-2.5 left-2.5 pointer-events-none">
                      <span className="px-2 py-0.5 text-[10px] font-semibold text-zinc-200 bg-black/70 backdrop-blur-md rounded border border-white/10">
                        {course.category}
                      </span>
                    </div>
                  )}

                  <div className="absolute top-2.5 right-2.5 pointer-events-none">
                    <span className="px-2 py-0.5 text-[10px] font-semibold text-emerald-300 bg-emerald-950/80 backdrop-blur-md rounded border border-emerald-500/40 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                      <span>{isCompleted ? "Completed" : "Enrolled"}</span>
                    </span>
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
                      </div>
                    )}

                    <div className="flex items-center gap-2 text-xs text-stone-400 dark:text-zinc-500 pt-1 font-mono">
                      <span>{course.sectionsCount} Sections</span>
                      <span>•</span>
                      <span>{course.totalLectures} Lectures</span>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-stone-400 dark:text-zinc-500" />
                        {formatDuration(course.totalDuration)}
                      </span>
                    </div>
                  </div>

                  {/* Progress & Actions */}
                  <div className="space-y-3 pt-3 border-t border-stone-100 dark:border-zinc-800">
                    <div className="space-y-1">
                      <div className="flex justify-between items-center text-xs text-stone-500 dark:text-zinc-400">
                        <span>
                          {course.completedLectures} of {course.totalLectures} lectures
                        </span>
                        <span className="font-mono font-medium text-stone-800 dark:text-zinc-200">
                          {course.progressPercentage}%
                        </span>
                      </div>
                      <ProgressBar progress={course.progressPercentage} size="sm" />
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <Link
                        href={`/courses/${course.slug}`}
                        className="flex-1 py-2 px-3 text-center text-xs font-medium text-stone-700 dark:text-zinc-300 hover:text-stone-900 dark:hover:text-white bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 rounded-xl transition-colors"
                      >
                        Overview
                      </Link>

                      <Link
                        href={
                          course.lastWatchedLecture
                            ? `/learn/${course.slug}/${course.lastWatchedLecture.id}`
                            : `/courses/${course.slug}`
                        }
                        className="btn-specular py-2 px-3.5 text-center text-xs font-semibold text-white bg-violet-600 hover:bg-violet-700 rounded-xl transition-colors flex items-center gap-1.5 shadow-sm"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>{isCompleted ? "Review" : hasStarted ? "Continue" : "Start"}</span>
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination & Load More Controls */}
      {courses.length > 0 && (
        <div className="pt-6 pb-2 flex flex-col items-center justify-center gap-3">
          {hasMore && (
            <button
              type="button"
              onClick={handleLoadMore}
              disabled={isLoadingMore}
              className="btn-specular px-6 py-3 bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 disabled:opacity-50 text-stone-900 dark:text-zinc-100 text-xs font-semibold rounded-xl border border-stone-200 dark:border-zinc-700 transition-all flex items-center gap-2 shadow-sm cursor-pointer"
            >
              {isLoadingMore ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-zinc-400 border-t-violet-500 rounded-full animate-spin" />
                  <span>Loading more courses...</span>
                </>
              ) : (
                <>
                  <span>Load More Courses</span>
                  <span className="text-stone-500 dark:text-zinc-400 font-normal">
                    (Showing {courses.length} of {total})
                  </span>
                </>
              )}
            </button>
          )}

          {!hasMore && (
            <p className="text-xs text-stone-500 dark:text-zinc-500 font-mono">
              Showing all {courses.length} of {total} enrolled course{total !== 1 ? "s" : ""}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
