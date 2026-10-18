import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Layers,
  GraduationCap,
  ChevronDown,
  Check,
  Search,
  Loader2,
  BookOpen,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import { DesktopSession, CurriculumCourseItem } from "../../types";
import { fetchCurriculumCourses } from "../../services/desktopWorkspace";
import { Badge } from "../ui/Badge";

export interface CourseWorkspaceSwitcherProps {
  session: DesktopSession | null;
  activeCourseId: string | null;
  onSelectCourseId: (courseId: string | null) => void;
  onSessionUpdate?: (updated: DesktopSession) => void;
  disabled?: boolean;
}

export const CourseWorkspaceSwitcher: React.FC<CourseWorkspaceSwitcherProps> = ({
  session,
  activeCourseId,
  onSelectCourseId,
  onSessionUpdate,
  disabled = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [courses, setCourses] = useState<CurriculumCourseItem[]>([]);
  const [activeCourse, setActiveCourse] = useState<CurriculumCourseItem | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<{
    page: number;
    limit: number;
    totalCourses: number;
    totalPages: number;
    hasNextPage: boolean;
  } | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Load active course metadata if scoped
  useEffect(() => {
    let isMounted = true;
    if (!activeCourseId || !session) {
      setActiveCourse(null);
      return;
    }

    // If active course is already in the loaded list, use it
    const existing = courses.find((c) => c.id === activeCourseId);
    if (existing) {
      setActiveCourse(existing);
      return;
    }

    // Clear stale activeCourse before resolving new activeCourseId
    setActiveCourse((prev) => (prev?.id === activeCourseId ? prev : null));

    // Otherwise fetch this single course to display its title & badge
    async function resolveActiveCourse() {
      try {
        const res = await fetchCurriculumCourses(session!, { courseId: activeCourseId! }, { onSessionUpdate });
        if (isMounted && res.courses?.length > 0) {
          setActiveCourse(res.courses[0]);
        }
      } catch (err: any) {
        console.warn("Could not fetch active course metadata:", err);
      }
    }
    resolveActiveCourse();
    return () => {
      isMounted = false;
    };
  }, [activeCourseId, session, courses, onSessionUpdate]);

  // Clear course list, active course, and pagination if session becomes null
  useEffect(() => {
    if (!session) {
      setCourses([]);
      setActiveCourse(null);
      setPagination(null);
      setIsOpen(false);
    }
  }, [session]);

  const latestCourseRequestRef = useRef<number>(0);

  // Fetch courses list
  const loadCourses = useCallback(
    async (targetPage: number, search: string, append = false) => {
      if (!session) return;
      const requestId = ++latestCourseRequestRef.current;
      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
      }
      setError(null);

      try {
        const res = await fetchCurriculumCourses(
          session,
          { page: targetPage, limit: 20, search: search.trim() || undefined },
          { onSessionUpdate }
        );

        // Discard stale or superseded responses
        if (requestId !== latestCourseRequestRef.current) return;

        if (append) {
          setCourses((prev) => {
            const existingIds = new Set(prev.map((c) => c.id));
            const newCourses = res.courses.filter((c) => !existingIds.has(c.id));
            return [...prev, ...newCourses];
          });
        } else {
          setCourses(res.courses || []);
        }

        if (res.pagination) {
          setPagination(res.pagination);
        }
      } catch (err: any) {
        if (requestId === latestCourseRequestRef.current) {
          setError(err.message || "Failed to load courses");
        }
      } finally {
        if (requestId === latestCourseRequestRef.current) {
          setIsLoading(false);
          setIsLoadingMore(false);
        }
      }
    },
    [session, onSessionUpdate]
  );

  // Load initial courses when dropdown opens or search changes
  useEffect(() => {
    if (isOpen) {
      loadCourses(page, debouncedSearch, page > 1);
    }
  }, [isOpen, page, debouncedSearch, loadCourses]);

  // Focus search input on open
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
      setFocusedIndex(-1);
    }
  }, [isOpen]);

  // Click outside to close
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) {
      if (e.key === "Enter" || e.key === "ArrowDown" || e.key === " ") {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    // Total options: 1 (Master Library) + courses.length
    const totalOptions = 1 + courses.length;

    if (e.key === "Escape") {
      e.preventDefault();
      setIsOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setFocusedIndex((prev) => (prev + 1) % totalOptions);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setFocusedIndex((prev) => (prev <= 0 ? totalOptions - 1 : prev - 1));
    } else if (e.key === "Enter") {
      if (focusedIndex >= 0) {
        e.preventDefault();
        if (focusedIndex === 0) {
          // Master Library
          onSelectCourseId(null);
          setIsOpen(false);
        } else if (focusedIndex > 0 && focusedIndex <= courses.length) {
          const selected = courses[focusedIndex - 1];
          onSelectCourseId(selected.id);
          setIsOpen(false);
        }
      }
    }
  };

  const handleSelectMaster = () => {
    onSelectCourseId(null);
    setIsOpen(false);
  };

  const handleSelectCourse = (course: CurriculumCourseItem) => {
    setActiveCourse(course);
    onSelectCourseId(course.id);
    setIsOpen(false);
  };

  const handleLoadMore = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (pagination && pagination.hasNextPage && !isLoadingMore) {
      setPage((prev) => prev + 1);
    }
  };

  const isMasterActive = !activeCourseId;

  return (
    <div
      ref={containerRef}
      className="relative inline-block text-left select-none"
      onKeyDown={handleKeyDown}
    >
      {/* Switcher Trigger Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`flex items-center gap-2.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all shadow-sm ${
          isOpen
            ? "border-brand ring-2 ring-brand/20 bg-surface-elevated"
            : "border-border-base hover:border-border-strong bg-surface hover:bg-surface-elevated"
        } ${disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"} text-content-primary`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        title={
          isMasterActive
            ? "Active: Master Course Library (Global view)"
            : `Active Course: ${activeCourse?.title || activeCourseId}`
        }
      >
        {isMasterActive ? (
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-5 h-5 rounded-lg bg-brand/10 border border-brand/20 flex items-center justify-center text-brand shrink-0">
              <Layers className="w-3.5 h-3.5" />
            </div>
            <div className="text-left flex flex-col min-w-0">
              <span className="truncate max-w-[200px] font-semibold text-content-primary leading-tight">
                Master Course Library
              </span>
              <span className="text-[10px] text-content-muted leading-tight">
                Global Workspace (All Assets)
              </span>
            </div>
            <Badge variant="neutral" size="sm" className="hidden sm:inline-flex text-[9px] px-1.5 py-0">
              Global
            </Badge>
          </div>
        ) : (
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-5 h-5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <GraduationCap className="w-3.5 h-3.5" />
            </div>
            <div className="text-left flex flex-col min-w-0">
              <span className="truncate max-w-[220px] font-semibold text-content-primary leading-tight">
                {activeCourse?.title || "Scoped Course Workspace"}
              </span>
              <span className="text-[10px] text-content-muted leading-tight truncate max-w-[220px]">
                Course Scoped Workspace
              </span>
            </div>
            {activeCourse?.status && (
              <Badge
                variant={activeCourse.status === "PUBLISHED" ? "success" : "warning"}
                size="sm"
                className="hidden sm:inline-flex text-[9px] px-1.5 py-0"
              >
                {activeCourse.status}
              </Badge>
            )}
          </div>
        )}

        <ChevronDown
          className={`w-3.5 h-3.5 text-content-muted transition-transform duration-150 shrink-0 ${
            isOpen ? "rotate-180 text-brand" : ""
          }`}
        />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute left-0 mt-1.5 w-84 sm:w-96 rounded-2xl bg-surface border border-border-base shadow-2xl z-50 overflow-hidden flex flex-col max-h-[480px] animate-in fade-in zoom-in-95 duration-100">
          {/* Header & Search */}
          <div className="p-2.5 border-b border-border-base bg-surface-subtle/50 space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-bold text-content-secondary uppercase tracking-wider">
                Select Workspace Scope
              </span>
              {pagination && (
                <span className="text-[10px] text-content-muted">
                  {pagination.totalCourses} {pagination.totalCourses === 1 ? "course" : "courses"}
                </span>
              )}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-content-muted pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search courses by title or slug..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-surface border border-border-base rounded-xl text-content-primary placeholder:text-content-muted focus:outline-none focus:border-brand focus:ring-1 focus:ring-brand"
              />
              {isLoading && (
                <Loader2 className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-brand animate-spin" />
              )}
            </div>
          </div>

          {/* Options List */}
          <div ref={listRef} className="overflow-y-auto flex-1 p-1.5 space-y-1 divide-y divide-border-subtle/40">
            {/* Option 0: Global Master Course Library */}
            <div className="pb-1">
              <button
                type="button"
                onClick={handleSelectMaster}
                className={`w-full flex items-center justify-between p-2 rounded-xl text-left transition-colors ${
                  isMasterActive
                    ? "bg-brand/10 text-brand font-semibold"
                    : focusedIndex === 0
                    ? "bg-surface-elevated text-content-primary"
                    : "hover:bg-surface-elevated text-content-secondary"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      isMasterActive
                        ? "bg-brand text-white"
                        : "bg-surface-elevated border border-border-base text-content-secondary"
                    }`}
                  >
                    <Layers className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-content-primary truncate">
                        Master Course Library
                      </span>
                      <Badge variant="brand" size="sm" className="text-[9px] px-1 py-0">
                        Default
                      </Badge>
                    </div>
                    <p className="text-[10px] text-content-muted truncate mt-0.5">
                      Global view of all educational assets & root folders
                    </p>
                  </div>
                </div>
                {isMasterActive && <Check className="w-4 h-4 text-brand shrink-0 ml-2" />}
              </button>
            </div>

            {/* Courses Section */}
            <div className="pt-1 space-y-0.5">
              <div className="px-2 py-1 text-[10px] font-semibold text-content-muted uppercase tracking-wider flex items-center justify-between">
                <span>Courses</span>
                {debouncedSearch && <span>Filtered by "{debouncedSearch}"</span>}
              </div>

              {error && (
                <div className="p-3 text-center text-rose-500 text-xs flex items-center justify-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{error}</span>
                </div>
              )}

              {courses.length === 0 && !isLoading && (
                <div className="py-6 text-center text-content-muted text-xs space-y-1">
                  <BookOpen className="w-6 h-6 mx-auto opacity-40 text-content-muted" />
                  <p>No courses found matching your search.</p>
                </div>
              )}

              {courses.map((course, idx) => {
                const isSelected = activeCourseId === course.id;
                const isFocused = focusedIndex === idx + 1;
                const totalLectures = (course.sections || []).reduce(
                  (acc, s) => acc + (s.lectures?.length || 0),
                  0
                );

                return (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => handleSelectCourse(course)}
                    className={`w-full flex items-center justify-between p-2 rounded-xl text-left transition-colors ${
                      isSelected
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold"
                        : isFocused
                        ? "bg-surface-elevated text-content-primary"
                        : "hover:bg-surface-elevated text-content-secondary"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          isSelected
                            ? "bg-emerald-600 text-white"
                            : "bg-surface-elevated border border-border-base text-content-secondary"
                        }`}
                      >
                        <GraduationCap className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-content-primary truncate max-w-[190px] sm:max-w-[220px]">
                            {course.title}
                          </span>
                          {course.status && (
                            <Badge
                              variant={course.status === "PUBLISHED" ? "success" : "warning"}
                              size="sm"
                              className="text-[9px] px-1 py-0 shrink-0"
                            >
                              {course.status}
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-content-muted mt-0.5">
                          <span>{course.sections?.length || 0} sections</span>
                          <span>•</span>
                          <span>{totalLectures} lectures</span>
                          {course.slug && (
                            <>
                              <span>•</span>
                              <span className="font-mono truncate max-w-[90px]">/{course.slug}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    {isSelected && (
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 ml-2" />
                    )}
                  </button>
                );
              })}

              {/* Load More Button */}
              {pagination && pagination.hasNextPage && (
                <div className="pt-2 px-1">
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    disabled={isLoadingMore}
                    className="w-full py-1.5 px-3 rounded-xl border border-border-base text-xs font-medium text-content-primary hover:bg-surface-elevated transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {isLoadingMore ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-brand" />
                        <span>Loading more courses...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 text-brand" />
                        <span>
                          Load More Courses ({pagination.totalCourses - courses.length} remaining)
                        </span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
