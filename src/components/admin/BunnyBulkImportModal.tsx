"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Search,
  Film,
  Play,
  Check,
  AlertTriangle,
  AlertCircle,
  Clock,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Eye,
  X,
  Layers,
  ArrowUp,
  ArrowDown,
  Trash2,
  Sparkles,
  ArrowRight,
  FolderPlus,
  CheckCircle2,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { formatTime, cn } from "@/lib/utils";
import { BunnyVideoItem, BunnyAssignedLecture } from "./BunnyVideoPickerModal";

export interface CourseOption {
  id: string;
  title: string;
  slug: string;
}

export interface SectionOption {
  id: string;
  title: string;
  courseId: string;
  sortOrder: number;
}

export interface ConfiguredImportItem {
  bunnyVideoId: string;
  originalVideo: BunnyVideoItem;
  title: string;
  duration: number;
  thumbnailUrl: string;
  isAssigned: boolean;
  assignedLectures?: BunnyAssignedLecture[];
  allowDuplicate: boolean;
}

interface BunnyBulkImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  courses: CourseOption[];
  sections: SectionOption[];
  preselectedCourseId?: string | null;
  preselectedSectionId?: string | null;
  onImportSuccess: (importedCount: number) => void;
  canReplace?: boolean;
}

type FilterTab = "UNASSIGNED" | "ALL" | "READY" | "PROCESSING" | "ASSIGNED";

/**
 * Sanitizes a video file name or title into a clean lecture title:
 * - Strips common video extensions (.mp4, .mov, .mkv, .webm, .avi, .m4v)
 * - Replaces underscores and excess dashes with single spaces
 * - Trims whitespace
 */
function cleanVideoTitle(rawTitle: string): string {
  if (!rawTitle) return "Untitled Lecture";
  let cleaned = rawTitle
    .replace(/\.(mp4|mov|mkv|webm|avi|m4v|flv|wmv)$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned || "Untitled Lecture";
}

export function BunnyBulkImportModal({
  isOpen,
  onClose,
  courses,
  sections,
  preselectedCourseId,
  preselectedSectionId,
  onImportSuccess,
  canReplace = true,
}: BunnyBulkImportModalProps) {
  // Wizard Step: 1 = Selection, 2 = Configure & Order
  const [step, setStep] = useState<1 | 2>(1);

  // Step 1: Browse & Filter State
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("UNASSIGNED");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(12);

  const [videos, setVideos] = useState<BunnyVideoItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Selection Map: Keyed by video GUID to preserve selections across pagination & filter changes
  const [selectedVideosMap, setSelectedVideosMap] = useState<Map<string, BunnyVideoItem>>(new Map());

  // Step 2: Target Course, Section & Order State
  const [targetCourseId, setTargetCourseId] = useState<string>("");
  const [targetSectionId, setTargetSectionId] = useState<string>("");
  const [defaultStatus, setDefaultStatus] = useState<"DRAFT" | "PUBLISHED">("DRAFT");
  const [configuredItems, setConfiguredItems] = useState<ConfiguredImportItem[]>([]);

  // Submission & Conflict State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [conflictingVideoIds, setConflictingVideoIds] = useState<string[]>([]);

  // Preview Player State
  const [previewingVideo, setPreviewingVideo] = useState<BunnyVideoItem | null>(null);
  const [previewEmbedUrl, setPreviewEmbedUrl] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Initialize target course and section when opening or props change
  useEffect(() => {
    if (isOpen) {
      const initialCourse = preselectedCourseId || (courses.length > 0 ? courses[0].id : "");
      setTargetCourseId(initialCourse);

      if (preselectedSectionId) {
        setTargetSectionId(preselectedSectionId);
      } else {
        const availableSections = sections.filter((s) => s.courseId === initialCourse);
        setTargetSectionId(availableSections.length > 0 ? availableSections[0].id : "");
      }
    }
  }, [isOpen, preselectedCourseId, preselectedSectionId, courses, sections]);

  // When target course changes in Step 2, update available sections
  const handleCourseChange = (newCourseId: string) => {
    setTargetCourseId(newCourseId);
    const availableSections = sections.filter((s) => s.courseId === newCourseId);
    setTargetSectionId(availableSections.length > 0 ? availableSections[0].id : "");
  };

  // Debounce search input (300ms)
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setCurrentPage(1);
    }, 300);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [searchInput]);

  // Fetch videos from Bunny Library API
  const fetchLibrary = useCallback(async () => {
    if (!isOpen) return;
    try {
      setIsLoading(true);
      setFetchError(null);

      const params = new URLSearchParams({
        page: String(currentPage),
        itemsPerPage: String(itemsPerPage),
      });

      if (debouncedSearch) {
        params.set("search", debouncedSearch);
      }

      if (activeTab !== "ALL") {
        params.set("status", activeTab);
      }

      const res = await fetch(`/api/admin/videos/bunny/library?${params.toString()}`, {
        cache: "no-store",
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}: Failed to fetch video library.`);
      }

      setVideos(data.items || []);
      setTotalItems(data.totalItems || 0);
    } catch (err: any) {
      console.error("Bunny library fetch error:", err);
      setFetchError(err.message || "Failed to communicate with video library.");
    } finally {
      setIsLoading(false);
    }
  }, [isOpen, currentPage, itemsPerPage, debouncedSearch, activeTab]);

  useEffect(() => {
    if (isOpen) {
      fetchLibrary();
    }
  }, [isOpen, fetchLibrary]);

  // Selection Handlers (Step 1)
  const handleToggleSelectVideo = (video: BunnyVideoItem) => {
    setSelectedVideosMap((prev) => {
      const next = new Map(prev);
      if (next.has(video.id)) {
        next.delete(video.id);
      } else {
        next.set(video.id, video);
      }
      return next;
    });
  };

  const handleSelectAllOnPage = () => {
    setSelectedVideosMap((prev) => {
      const next = new Map(prev);
      const allSelected = videos.every((v) => next.has(v.id));
      if (allSelected) {
        // Deselect all on current page
        videos.forEach((v) => next.delete(v.id));
      } else {
        // Select all on current page
        videos.forEach((v) => next.set(v.id, v));
      }
      return next;
    });
  };

  const handleClearAllSelections = () => {
    setSelectedVideosMap(new Map());
  };

  // Preview Handlers
  const handleOpenPreview = async (video: BunnyVideoItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setPreviewingVideo(video);
    setPreviewEmbedUrl(null);
    setPreviewError(null);
    setIsPreviewLoading(true);

    try {
      const res = await fetch(`/api/admin/videos/bunny/preview?videoId=${encodeURIComponent(video.id)}`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to generate preview embed token.");
      }

      setPreviewEmbedUrl(data.embedUrl);
    } catch (err: any) {
      console.error("Preview generation error:", err);
      setPreviewError(err.message || "Unable to load preview player.");
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const handleClosePreview = () => {
    setPreviewingVideo(null);
    setPreviewEmbedUrl(null);
    setPreviewError(null);
    setIsPreviewLoading(false);
  };

  // Transition to Step 2: Configure & Order
  const handleProceedToConfigure = () => {
    const selectedList = Array.from(selectedVideosMap.values());
    if (selectedList.length === 0) return;

    // Convert into ConfiguredImportItem list with cleaned title
    const configured: ConfiguredImportItem[] = selectedList.map((v) => ({
      bunnyVideoId: v.id,
      originalVideo: v,
      title: cleanVideoTitle(v.title),
      duration: v.length || 0,
      thumbnailUrl: v.thumbnailUrl || "",
      isAssigned: Boolean(v.isAssigned),
      assignedLectures: v.assignedLectures,
      allowDuplicate: false,
    }));

    setConfiguredItems(configured);
    setStep(2);
    setSubmitError(null);
    setConflictingVideoIds([]);
  };

  // Step 2 Reordering and Item Modification
  const handleMoveItem = (index: number, direction: "UP" | "DOWN") => {
    const targetIndex = direction === "UP" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= configuredItems.length) return;

    setConfiguredItems((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[targetIndex];
      next[targetIndex] = temp;
      return next;
    });
  };

  const handleUpdateItemTitle = (index: number, newTitle: string) => {
    setConfiguredItems((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], title: newTitle };
      return next;
    });
  };

  const handleToggleAllowDuplicate = (index: number) => {
    setConfiguredItems((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], allowDuplicate: !next[index].allowDuplicate };
      return next;
    });
  };

  const handleRemoveConfiguredItem = (index: number) => {
    const itemToRemove = configuredItems[index];
    setConfiguredItems((prev) => prev.filter((_, i) => i !== index));

    // Also uncheck from selection map
    setSelectedVideosMap((prev) => {
      const next = new Map(prev);
      next.delete(itemToRemove.bunnyVideoId);
      return next;
    });
  };

  // Submit Bulk Import to Backend API
  const handleSubmitBulkImport = async () => {
    if (!targetCourseId) {
      setSubmitError("Please select a target course.");
      return;
    }
    if (!targetSectionId) {
      setSubmitError("Please select a target section.");
      return;
    }
    if (configuredItems.length === 0) {
      setSubmitError("No videos selected for import.");
      return;
    }

    try {
      setIsSubmitting(true);
      setSubmitError(null);
      setConflictingVideoIds([]);

      const payload = {
        courseId: targetCourseId,
        sectionId: targetSectionId,
        defaultStatus,
        items: configuredItems.map((item) => ({
          bunnyVideoId: item.bunnyVideoId,
          title: item.title,
          duration: item.duration,
          thumbnailUrl: item.thumbnailUrl,
          status: defaultStatus,
          allowDuplicate: item.allowDuplicate,
        })),
      };

      const res = await fetch("/api/admin/videos/bunny/bulk-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        if (res.status === 409 && data.collidingVideoIds) {
          setConflictingVideoIds(data.collidingVideoIds);
          setSubmitError(
            "One or more videos are already assigned in the curriculum. Please review the highlighted videos below and confirm intentional reuse if permitted."
          );
          return;
        }
        throw new Error(data.error || `HTTP ${res.status}: Failed to execute bulk import.`);
      }

      // Success
      const count = data.importedCount || configuredItems.length;
      handleClearAllSelections();
      setStep(1);
      onClose();
      onImportSuccess(count);
    } catch (err: any) {
      console.error("Bulk import error:", err);
      setSubmitError(err.message || "Failed to create lectures in bulk.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Reset modal when closing
  const handleModalClose = () => {
    if (isSubmitting) return;
    setStep(1);
    setSubmitError(null);
    setConflictingVideoIds([]);
    handleClosePreview();
    onClose();
  };

  const selectedCount = selectedVideosMap.size;
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const isAllCurrentPageSelected = videos.length > 0 && videos.every((v) => selectedVideosMap.has(v.id));

  // Available sections for chosen course
  const availableSections = sections.filter((s) => s.courseId === targetCourseId);

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleModalClose}
      title=""
      maxWidth="max-w-6xl"
    >
      <div className="flex flex-col h-[85vh] dark:bg-[#181824] bg-stone-50 text-stone-900 dark:text-stone-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500">
              <FolderPlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                Bulk Import Bunny Videos
                <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 font-semibold border border-amber-500/20">
                  Step {step} of 2
                </span>
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {step === 1
                  ? "Select multiple videos from your Bunny Stream library to import as draft lectures."
                  : "Review target section, rename lectures, and arrange your curriculum sequence."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleModalClose}
            className="p-1.5 rounded-lg text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#181824] hover:bg-stone-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* STEP 1: Video Selection View */}
        {step === 1 && (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Filter & Search Bar */}
            <div className="p-4 border-b dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-1 min-w-[260px]">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 dark:text-stone-500" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search by video title..."
                    className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg pl-9 pr-8 py-2 text-xs text-stone-900 dark:text-stone-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500/50"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={() => setSearchInput("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 dark:text-stone-500 hover:text-stone-700 dark:text-stone-300"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Status Filter Tabs */}
              <div className="flex items-center dark:bg-[#12121a] bg-white p-1 rounded-lg border dark:border-[#272732] border-stone-200 gap-1 overflow-x-auto">
                {(
                  [
                    { id: "UNASSIGNED", label: "Unassigned" },
                    { id: "ALL", label: "All Videos" },
                    { id: "READY", label: "Ready" },
                    { id: "PROCESSING", label: "Processing" },
                    { id: "ASSIGNED", label: "Assigned" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setCurrentPage(1);
                    }}
                    className={cn(
                      "px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap",
                      activeTab === tab.id
                        ? "bg-violet-600 text-white font-bold shadow-sm"
                        : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#181824] hover:bg-stone-100"
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Select All on Page Toggle */}
              <button
                type="button"
                onClick={handleSelectAllOnPage}
                disabled={videos.length === 0}
                className="px-3 py-1.5 rounded-lg border dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-xs font-semibold text-stone-700 dark:text-stone-300 transition-colors disabled:opacity-40"
              >
                {isAllCurrentPageSelected ? "Deselect Page" : "Select All on Page"}
              </button>
            </div>

            {/* Video Grid */}
            <div className="flex-1 overflow-y-auto p-4 dark:bg-[#181824] bg-stone-50">
              {isLoading ? (
                <div className="flex flex-col items-center justify-center h-64 text-stone-400 dark:text-stone-500 gap-3">
                  <RefreshCw className="w-6 h-6 animate-spin text-amber-500" />
                  <p className="text-xs">Loading Bunny Stream video library...</p>
                </div>
              ) : fetchError ? (
                <div className="flex flex-col items-center justify-center h-64 text-red-400 gap-3">
                  <AlertCircle className="w-8 h-8 text-red-500" />
                  <p className="text-xs font-semibold">{fetchError}</p>
                  <button
                    type="button"
                    onClick={fetchLibrary}
                    className="px-3 py-1.5 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg text-xs text-stone-800 dark:text-stone-200 hover:dark:bg-[#181824] hover:bg-stone-100"
                  >
                    Try Again
                  </button>
                </div>
              ) : videos.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-64 text-stone-400 dark:text-stone-500 gap-2">
                  <Film className="w-8 h-8 text-zinc-600" />
                  <p className="text-xs font-semibold text-stone-500 dark:text-stone-400">No videos found</p>
                  <p className="text-[11px] text-zinc-600">
                    {debouncedSearch
                      ? "No videos matching your search criteria."
                      : "No videos found in this filter category."}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                  {videos.map((video) => {
                    const isSelected = selectedVideosMap.has(video.id);

                    return (
                      <div
                        key={video.id}
                        data-testid="bulk-video-card"
                        data-video-id={video.id}
                        data-assigned={video.isAssigned}
                        onClick={() => handleToggleSelectVideo(video)}
                        className={cn(
                          "relative rounded-xl border p-3 cursor-pointer transition-all flex flex-col justify-between group",
                          isSelected
                            ? "border-amber-500 bg-amber-500/5 ring-1 ring-amber-500/40"
                            : "dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white hover:dark:border-[#272732] hover:border-stone-300 hover:dark:bg-[#181824] hover:bg-stone-50"
                        )}
                      >
                        {/* Checkbox badge */}
                        <div className="absolute top-4 left-4 z-10">
                          <div
                            className={cn(
                              "w-5 h-5 rounded flex items-center justify-center transition-colors shadow-sm",
                              isSelected
                                ? "bg-amber-500 text-zinc-950 font-bold"
                                : "bg-black/60 border border-zinc-600 text-transparent group-hover:border-zinc-400"
                            )}
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </div>
                        </div>

                        {/* Thumbnail & duration */}
                        <div className="relative aspect-video rounded-lg overflow-hidden bg-black/60 border dark:border-[#272732] border-stone-200 mb-2.5">
                          {video.thumbnailUrl ? (
                            <img
                              src={video.thumbnailUrl}
                              alt={video.title}
                              className="w-full h-full object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-zinc-600">
                              <Film className="w-6 h-6" />
                            </div>
                          )}

                          {/* Duration Pill */}
                          <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 backdrop-blur-sm text-[10px] font-mono text-stone-700 dark:text-stone-300 flex items-center gap-1">
                            <Clock className="w-2.5 h-2.5 text-stone-500 dark:text-stone-400" />
                            {formatTime(video.length)}
                          </div>

                          {/* Quick Preview Button */}
                          <button
                            type="button"
                            data-testid="bulk-video-preview"
                            onClick={(e) => handleOpenPreview(video, e)}
                            className="absolute top-1.5 right-1.5 p-1 rounded-md bg-black/70 hover:bg-black text-stone-700 dark:text-stone-300 hover:text-white transition-colors"
                            title="Preview video"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Title & Metadata */}
                        <div>
                          <h4
                            className="text-xs font-semibold text-stone-800 dark:text-stone-200 line-clamp-2 mb-2 title-hover"
                            title={video.title}
                          >
                            {video.title}
                          </h4>

                          <div className="flex items-center justify-between text-[11px] pt-2 border-t dark:border-[#272732] border-stone-200 text-stone-400 dark:text-stone-500">
                            {/* Processing Status */}
                            <span
                              className={cn(
                                "px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider",
                                video.status === "READY"
                                  ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                  : video.status === "PROCESSING" || video.status === "UPLOADING"
                                  ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                                  : "bg-red-500/10 text-red-400 border border-red-500/20"
                              )}
                            >
                              {video.status}
                            </span>

                            {/* Assigned Status */}
                            {video.isAssigned ? (
                              <span
                                className="text-[10px] text-amber-400/90 flex items-center gap-1 font-medium"
                                title={`Assigned to ${video.assignedCount} lecture(s)`}
                              >
                                <AlertTriangle className="w-3 h-3 text-amber-400" />
                                Assigned ({video.assignedCount})
                              </span>
                            ) : (
                              <span className="text-[10px] text-stone-400 dark:text-stone-500 font-medium">Unassigned</span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bottom Selection Tray & Pagination */}
            <div className="p-4 border-t dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white flex flex-wrap items-center justify-between gap-3">
              {/* Pagination */}
              <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                <span>
                  Page {currentPage} of {totalPages} ({totalItems} total)
                </span>
                <div className="flex items-center gap-1 ml-2">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage <= 1 || isLoading}
                    className="p-1 rounded dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 disabled:opacity-40 text-stone-700 dark:text-stone-300"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage >= totalPages || isLoading}
                    className="p-1 rounded dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 disabled:opacity-40 text-stone-700 dark:text-stone-300"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Selection Counter & Action */}
              <div className="flex items-center gap-3">
                {selectedCount > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllSelections}
                    className="text-xs text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 underline underline-offset-4"
                  >
                    Clear All ({selectedCount})
                  </button>
                )}

                <button
                  type="button"
                  data-testid="bulk-next-button"
                  disabled={selectedCount === 0}
                  onClick={handleProceedToConfigure}
                  className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-950 font-bold text-xs flex items-center gap-2 transition-colors shadow-sm"
                >
                  Configure Import ({selectedCount})
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: Configure & Order Lectures View */}
        {step === 2 && (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Target Destination Selectors */}
            <div className="p-4 border-b dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Target Course */}
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">Target Course</label>
                <select
                  value={targetCourseId}
                  onChange={(e) => handleCourseChange(e.target.value)}
                  className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500"
                >
                  {courses.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.title}
                    </option>
                  ))}
                </select>
              </div>

              {/* Target Section */}
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">Target Section</label>
                <select
                  value={targetSectionId}
                  onChange={(e) => setTargetSectionId(e.target.value)}
                  disabled={availableSections.length === 0}
                  className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500 disabled:opacity-50"
                >
                  {availableSections.length === 0 ? (
                    <option value="">No sections available in this course</option>
                  ) : (
                    availableSections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        {sec.title}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {/* Default Lecture Status */}
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">Default Lecture Status</label>
                <div className="flex items-center gap-2 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-1">
                  <button
                    type="button"
                    onClick={() => setDefaultStatus("DRAFT")}
                    className={cn(
                      "flex-1 py-1 rounded text-xs font-semibold transition-colors",
                      defaultStatus === "DRAFT"
                        ? "bg-amber-500 text-zinc-950 shadow-sm"
                        : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
                    )}
                  >
                    DRAFT (Safe)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDefaultStatus("PUBLISHED")}
                    className={cn(
                      "flex-1 py-1 rounded text-xs font-semibold transition-colors",
                      defaultStatus === "PUBLISHED"
                        ? "bg-emerald-500 text-zinc-950 shadow-sm"
                        : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
                    )}
                  >
                    PUBLISHED
                  </button>
                </div>
              </div>
            </div>

            {/* Error Banner */}
            {submitError && (
              <div className="mx-4 mt-4 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                <span>{submitError}</span>
              </div>
            )}

            {/* Proposed Lectures Sequence Table */}
            <div className="flex-1 overflow-y-auto p-4 dark:bg-[#181824] bg-stone-50">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-bold text-stone-700 dark:text-stone-300 uppercase tracking-wider">
                  Proposed Lectures Sequence ({configuredItems.length} items)
                </h3>
                <span className="text-[11px] text-stone-400 dark:text-stone-500">
                  Drag or use arrows to adjust lesson sequence. Lecture titles can be edited directly.
                </span>
              </div>

              <div className="space-y-2">
                {configuredItems.map((item, index) => {
                  const isColliding = conflictingVideoIds.includes(item.bunnyVideoId.toLowerCase());

                  return (
                    <div
                      key={item.bunnyVideoId}
                      className={cn(
                        "rounded-xl border p-3 dark:bg-[#12121a] bg-white flex items-center gap-3 transition-colors",
                        isColliding
                          ? "border-red-500/60 bg-red-500/5 ring-1 ring-red-500/30"
                          : item.isAssigned
                          ? "border-amber-500/40 bg-amber-500/5"
                          : "dark:border-[#272732] border-stone-200"
                      )}
                    >
                      {/* Order Controls */}
                      <div className="flex flex-col items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMoveItem(index, "UP")}
                          disabled={index === 0}
                          className="p-1 rounded text-stone-400 dark:text-stone-500 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#181824] hover:bg-stone-100 disabled:opacity-20"
                          title="Move up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-xs font-mono font-bold text-stone-500 dark:text-stone-400">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleMoveItem(index, "DOWN")}
                          disabled={index === configuredItems.length - 1}
                          className="p-1 rounded text-stone-400 dark:text-stone-500 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#181824] hover:bg-stone-100 disabled:opacity-20"
                          title="Move down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Thumbnail */}
                      <div className="relative w-20 aspect-video rounded overflow-hidden bg-black shrink-0 border dark:border-[#272732] border-stone-200">
                        {item.thumbnailUrl ? (
                          <img
                            src={item.thumbnailUrl}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-zinc-600">
                            <Film className="w-4 h-4" />
                          </div>
                        )}
                        <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/80 text-[9px] font-mono text-stone-700 dark:text-stone-300">
                          {formatTime(item.duration)}
                        </span>
                      </div>

                      {/* Title Input & Conflict Badge */}
                      <div className="flex-1 min-w-0">
                        <input
                          type="text"
                          data-testid="bulk-lecture-title-input"
                          value={item.title}
                          onChange={(e) => handleUpdateItemTitle(index, e.target.value)}
                          placeholder="Lecture title"
                          className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg px-3 py-1.5 text-xs text-stone-900 dark:text-stone-100 font-semibold focus:outline-none focus:border-amber-500"
                        />

                        {/* Duplicate Alert & Intentional Reuse Checkbox */}
                        {(item.isAssigned || isColliding) && (
                          <div className="mt-2 flex flex-wrap items-center gap-3">
                            <span className="text-[11px] text-amber-400 font-medium flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                              Video already assigned elsewhere in curriculum
                            </span>

                            <label className="flex items-center gap-1.5 text-[11px] text-stone-700 dark:text-stone-300 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                data-testid="bulk-duplicate-checkbox"
                                checked={item.allowDuplicate}
                                onChange={() => handleToggleAllowDuplicate(index)}
                                className="w-3.5 h-3.5 rounded dark:bg-[#12121a] bg-stone-50 dark:border-[#272732] border-stone-300 text-amber-500 focus:ring-0"
                              />
                              <span>Confirm intentional duplicate assignment</span>
                            </label>
                          </div>
                        )}
                      </div>

                      {/* Remove Button */}
                      <button
                        type="button"
                        onClick={() => handleRemoveConfiguredItem(index)}
                        className="p-2 text-stone-400 dark:text-stone-500 hover:text-red-400 hover:dark:bg-[#181824] hover:bg-stone-100 rounded-lg transition-colors"
                        title="Remove from import"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom Actions for Step 2 */}
            <div className="p-4 border-t dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white flex items-center justify-between">
              <button
                type="button"
                onClick={() => setStep(1)}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-lg border dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-xs font-semibold text-stone-700 dark:text-stone-300 flex items-center gap-1.5 transition-colors disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
                Back to Selection
              </button>

              <div className="flex items-center gap-3">
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  Ready to import <strong className="text-stone-800 dark:text-stone-200">{configuredItems.length}</strong> lecture(s)
                </span>
                <button
                  type="button"
                  data-testid="bulk-submit-import"
                  onClick={handleSubmitBulkImport}
                  disabled={isSubmitting || configuredItems.length === 0}
                  className="px-6 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-950 font-bold text-xs flex items-center gap-2 transition-colors shadow-sm"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Importing Lectures...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Import {configuredItems.length} Lectures Now
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* In-Modal Video Preview Player Overlay */}
        {previewingVideo && (
          <div className="absolute inset-0 z-30 bg-black/90 backdrop-blur-md flex flex-col p-6 animate-fade-in">
            <div className="flex items-center justify-between pb-4 border-b dark:border-[#272732] border-stone-200">
              <div className="flex items-center gap-2">
                <Play className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-white line-clamp-1">
                  Preview: {previewingVideo.title}
                </h3>
              </div>
              <button
                type="button"
                data-testid="bulk-preview-close"
                onClick={handleClosePreview}
                className="p-1.5 rounded-lg text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#181824] hover:bg-stone-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 flex items-center justify-center p-4">
              {isPreviewLoading ? (
                <div className="flex flex-col items-center gap-2 text-stone-500 dark:text-stone-400">
                  <RefreshCw className="w-6 h-6 animate-spin text-amber-500" />
                  <span className="text-xs">Generating secure preview token...</span>
                </div>
              ) : previewError ? (
                <div className="text-center text-red-400 text-xs">
                  <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-2" />
                  {previewError}
                </div>
              ) : previewEmbedUrl ? (
                <div className="w-full max-w-4xl aspect-video rounded-xl overflow-hidden shadow-2xl border dark:border-[#272732] border-stone-200 bg-black">
                  <iframe
                    src={previewEmbedUrl}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
