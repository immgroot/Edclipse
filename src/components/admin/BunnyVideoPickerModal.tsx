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
  Link2,
  X,
  Layers,
  Sparkles,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { formatTime, cn } from "@/lib/utils";

export interface BunnyAssignedLecture {
  lectureId: string;
  lectureTitle: string;
  lectureStatus: string;
  sectionId: string;
  sectionTitle: string;
  courseId: string;
  courseTitle: string;
  courseSlug: string;
}

export interface BunnyVideoItem {
  id: string; // GUID
  title: string;
  dateUploaded: string;
  views: number;
  length: number; // duration in seconds
  status: "UPLOADING" | "PROCESSING" | "READY" | "FAILED";
  rawStatusCode: number;
  thumbnailUrl: string;
  previewAnimationUrl?: string;
  availableResolutions: string[];
  width: number;
  height: number;
  storageSize: number;
  hasMP4Fallback: boolean;
  collectionId?: string | null;
  assignedLectures?: BunnyAssignedLecture[];
  isAssigned?: boolean;
  assignedCount?: number;
}

interface BunnyVideoPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectVideo: (video: BunnyVideoItem) => void;
  currentVideoId?: string | null;
  canLink?: boolean;
  canReplace?: boolean;
}

type FilterTab = "ALL" | "UNASSIGNED" | "ASSIGNED" | "READY" | "PROCESSING";

export function BunnyVideoPickerModal({
  isOpen,
  onClose,
  onSelectVideo,
  currentVideoId,
  canLink = true,
  canReplace = true,
}: BunnyVideoPickerModalProps) {
  // Search & Filter State
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(12);

  // Data & Fetching State
  const [videos, setVideos] = useState<BunnyVideoItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isConfigured, setIsConfigured] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Hover animated preview tracking
  const [hoveredVideoId, setHoveredVideoId] = useState<string | null>(null);

  // In-modal Video Preview Player State
  const [previewingVideo, setPreviewingVideo] = useState<BunnyVideoItem | null>(null);
  const [previewEmbedUrl, setPreviewEmbedUrl] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Duplicate Warning Confirmation Dialog State
  const [pendingSelection, setPendingSelection] = useState<BunnyVideoItem | null>(null);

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

  // Reset page when tab changes
  const handleTabChange = (tab: FilterTab) => {
    setActiveTab(tab);
    setCurrentPage(1);
  };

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

      if (data.isConfigured === false) {
        setIsConfigured(false);
        setVideos([]);
        setTotalItems(0);
        return;
      }

      setIsConfigured(true);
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

  // Load preview embed URL when previewingVideo changes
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

  // Handle card selection with duplicate check
  const handleInitiateSelect = (video: BunnyVideoItem) => {
    // If user lacks link/replace permission, disallow selection
    const isReplacing = Boolean(currentVideoId && currentVideoId.toLowerCase() !== video.id.toLowerCase());
    if (isReplacing && !canReplace) {
      alert("You do not have permission to replace video assets (content.curriculum.video.replace).");
      return;
    }
    if (!currentVideoId && !canLink) {
      alert("You do not have permission to link video assets (content.curriculum.video.link).");
      return;
    }

    // Check if video is already assigned to any lectures
    if (video.assignedLectures && video.assignedLectures.length > 0) {
      // Check if it's assigned to lectures OTHER than current
      setPendingSelection(video);
      return;
    }

    // Direct selection if unassigned
    onSelectVideo(video);
    onClose();
  };

  const handleConfirmDuplicateSelection = () => {
    if (pendingSelection) {
      onSelectVideo(pendingSelection);
      setPendingSelection(null);
      onClose();
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));

  // Helper for resolution label
  const getResolutionBadge = (video: BunnyVideoItem) => {
    if (video.availableResolutions && video.availableResolutions.length > 0) {
      const highest = video.availableResolutions[video.availableResolutions.length - 1];
      return `${highest}p`;
    }
    if (video.height) {
      return `${video.height}p`;
    }
    return null;
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Bunny Stream Video Library"
        description="Browse, search, preview, and select videos directly from your Bunny Stream library."
        maxWidth="max-w-6xl"
      >
        <div className="space-y-4">
          {/* Top Bar: Search, Filters & Page Size */}
          <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between pb-3 border-b dark:border-[#272732] border-stone-200">
            {/* Search Input */}
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-stone-500 dark:text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search videos by title..."
                className="w-full pl-9 pr-8 py-2 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:text-stone-500 focus:outline-none focus:border-amber-500 transition-colors"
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

            {/* Filter Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 text-xs">
              {(
                [
                  { id: "ALL", label: "All Videos" },
                  { id: "UNASSIGNED", label: "Unassigned Only" },
                  { id: "ASSIGNED", label: "Assigned" },
                  { id: "READY", label: "Ready" },
                  { id: "PROCESSING", label: "Processing" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={cn(
                    "px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap",
                    activeTab === tab.id
                      ? "bg-violet-600 text-white font-bold shadow-sm"
                      : "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#181824] bg-stone-100"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Items Per Page Selector */}
            <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 shrink-0 self-end md:self-auto">
              <span>Show:</span>
              <select
                value={itemsPerPage}
                onChange={(e) => {
                  setItemsPerPage(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg px-2.5 py-1.5 text-xs text-stone-800 dark:text-stone-200 focus:border-amber-500 transition-colors"
              >
                <option value={12}>12</option>
                <option value={24}>24</option>
                <option value={48}>48</option>
              </select>
            </div>
          </div>

          {/* Main Content Area */}
          {!isConfigured ? (
            <div className="p-8 rounded-xl bg-amber-950/20 border border-amber-800/40 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
              <div className="text-sm font-semibold text-amber-300">
                Bunny Stream Library Unconfigured
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto">
                Bunny Stream credentials are not configured on this server. Please ensure{" "}
                <code className="text-amber-400 font-mono">BUNNY_STREAM_LIBRARY_ID</code> and{" "}
                <code className="text-amber-400 font-mono">BUNNY_STREAM_API_KEY</code> are set.
              </p>
            </div>
          ) : fetchError ? (
            <div className="p-8 rounded-xl bg-rose-950/20 border border-rose-800/40 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
              <div className="text-sm font-semibold text-rose-300">Failed to Load Videos</div>
              <p className="text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto">{fetchError}</p>
              <button
                type="button"
                onClick={fetchLibrary}
                className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-xs font-semibold text-stone-900 dark:text-stone-100 rounded-lg transition-colors inline-flex items-center gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          ) : isLoading ? (
            /* Skeleton Loading Grid */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: itemsPerPage }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-xl border dark:border-[#272732] border-stone-200 dark:bg-[#181824] bg-stone-100 p-3 space-y-3 animate-pulse"
                >
                  <div className="w-full aspect-video dark:bg-[#12121a] bg-stone-50 rounded-lg" />
                  <div className="h-4 dark:bg-[#181824] bg-stone-100 rounded w-3/4" />
                  <div className="flex items-center justify-between pt-1">
                    <div className="h-3 dark:bg-[#181824] bg-stone-100 rounded w-1/4" />
                    <div className="h-3 dark:bg-[#181824] bg-stone-100 rounded w-1/4" />
                  </div>
                </div>
              ))}
            </div>
          ) : videos.length === 0 ? (
            /* Empty State */
            <div className="p-12 rounded-xl dark:bg-[#181824] bg-stone-50/40 border dark:border-[#272732] border-stone-200 text-center space-y-3">
              <Film className="w-10 h-10 text-zinc-600 mx-auto" />
              <div className="text-sm font-medium text-stone-700 dark:text-stone-300">No videos found</div>
              <p className="text-xs text-stone-400 dark:text-stone-500 max-w-sm mx-auto">
                {debouncedSearch
                  ? `No video titles matched "${debouncedSearch}". Try a different search term or filter.`
                  : "No videos match the selected filter tab."}
              </p>
              {(debouncedSearch || activeTab !== "ALL") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput("");
                    setActiveTab("ALL");
                  }}
                  className="px-3 py-1.5 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-xs font-medium text-stone-800 dark:text-stone-200 rounded-lg transition-colors"
                >
                  Clear Filters
                </button>
              )}
            </div>
          ) : (
            /* Video Cards Grid */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 max-h-[60vh] overflow-y-auto pr-1">
              {videos.map((video) => {
                const isCurrent =
                  currentVideoId &&
                  currentVideoId.toLowerCase() === video.id.toLowerCase();
                const resolution = getResolutionBadge(video);
                const isHovered = hoveredVideoId === video.id;

                return (
                  <div
                    key={video.id}
                    onMouseEnter={() => setHoveredVideoId(video.id)}
                    onMouseLeave={() => setHoveredVideoId(null)}
                    className={cn(
                      "group relative rounded-xl border dark:bg-[#181824] bg-stone-100 p-3 flex flex-col justify-between transition-all hover:border-zinc-600 hover:shadow-lg",
                      isCurrent
                        ? "border-amber-500/80 ring-1 ring-amber-500/50 bg-amber-950/10"
                        : "dark:border-[#272732] border-stone-200"
                    )}
                  >
                    {/* Thumbnail Section with Badges */}
                    <div className="relative aspect-video w-full rounded-lg overflow-hidden dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200">
                      {video.thumbnailUrl ? (
                        <img
                          src={
                            isHovered && video.previewAnimationUrl
                              ? video.previewAnimationUrl
                              : video.thumbnailUrl
                          }
                          alt={video.title}
                          className="w-full h-full object-cover transition-opacity duration-300"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-zinc-600">
                          <Film className="w-8 h-8" />
                        </div>
                      )}

                      {/* Top Badges: Status & Current Indicator */}
                      <div className="absolute top-2 left-2 flex items-center gap-1.5">
                        {isCurrent && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500 text-zinc-950 font-bold text-[10px] tracking-wide shadow">
                            ATTACHED
                          </span>
                        )}
                        <span
                          className={cn(
                            "px-2 py-0.5 rounded-full text-[10px] font-semibold backdrop-blur-md shadow",
                            video.status === "READY"
                              ? "bg-emerald-950/80 text-emerald-300 border border-emerald-600/40"
                              : video.status === "PROCESSING" || video.status === "UPLOADING"
                              ? "bg-amber-950/80 text-amber-300 border border-amber-600/40 animate-pulse"
                              : "bg-rose-950/80 text-rose-300 border border-rose-600/40"
                          )}
                        >
                          {video.status === "READY"
                            ? "Ready"
                            : video.status === "PROCESSING"
                            ? "Transcoding"
                            : video.status === "UPLOADING"
                            ? "Uploading"
                            : "Failed"}
                        </span>
                      </div>

                      {/* Top Right: Resolution Badge */}
                      {resolution && (
                        <div className="absolute top-2 right-2">
                          <span className="px-1.5 py-0.5 rounded dark:bg-[#12121a] bg-white backdrop-blur-md text-stone-700 dark:text-stone-300 font-mono text-[10px] border dark:border-[#272732] border-stone-300/60 shadow">
                            {resolution}
                          </span>
                        </div>
                      )}

                      {/* Bottom Right: Duration Badge */}
                      {video.length > 0 && (
                        <div className="absolute bottom-2 right-2">
                          <span className="px-2 py-0.5 rounded bg-black/85 backdrop-blur-md text-stone-800 dark:text-stone-200 font-mono text-[10px] font-semibold border border-white/10 shadow">
                            {formatTime(video.length)}
                          </span>
                        </div>
                      )}

                      {/* Hover Overlay with Preview Button */}
                      <div className="absolute inset-0 bg-black/60 backdrop-blur-[1px] opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => handleOpenPreview(video, e)}
                          className="px-3 py-1.5 rounded-lg dark:bg-[#12121a] bg-white hover:dark:bg-[#181824] bg-stone-100 text-stone-900 dark:text-stone-100 text-xs font-semibold flex items-center gap-1.5 border dark:border-[#272732] border-stone-300 shadow-xl transition-transform active:scale-95"
                        >
                          <Play className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                          <span>Preview</span>
                        </button>
                      </div>
                    </div>

                    {/* Metadata Section */}
                    <div className="pt-3 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h4
                          className="text-xs font-semibold text-stone-900 dark:text-stone-100 line-clamp-1 title"
                          title={video.title}
                        >
                          {video.title || "Untitled Video"}
                        </h4>
                      </div>

                      {/* Assignment Reference & Warnings */}
                      <div className="text-[11px]">
                        {video.isAssigned && video.assignedLectures && video.assignedLectures.length > 0 ? (
                          <div className="group/assigned relative inline-block">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-950/60 text-amber-300 border border-amber-800/60 text-[10px] font-medium cursor-help">
                              <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                              <span>Assigned ({video.assignedLectures.length})</span>
                            </span>
                            {/* Hover tooltip showing lecture assignments */}
                            <div className="hidden group-hover/assigned:block absolute z-20 left-0 bottom-full mb-1 w-64 p-2.5 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-300 rounded-lg shadow-2xl text-[10px] text-stone-700 dark:text-stone-300 space-y-1 pointer-events-none">
                              <span className="font-semibold text-stone-900 dark:text-stone-100 block border-b dark:border-[#272732] border-stone-200 pb-1">
                                Linked Curricula:
                              </span>
                              {video.assignedLectures.map((lec, idx) => (
                                <div key={idx} className="truncate text-stone-500 dark:text-stone-400">
                                  <span className="text-stone-800 dark:text-stone-200">{lec.courseTitle}</span>
                                  {" › "}
                                  <span>{lec.sectionTitle}</span>
                                  {" › "}
                                  <span className="text-amber-400">{lec.lectureTitle}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md dark:bg-[#12121a] bg-stone-50 text-stone-500 dark:text-stone-400 border dark:border-[#272732] border-stone-200 text-[10px]">
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span>Unassigned</span>
                          </span>
                        )}
                      </div>

                      {/* Video GUID snippet */}
                      <div className="pt-1 flex items-center justify-between text-[10px] text-stone-400 dark:text-stone-500 font-mono">
                        <span className="truncate max-w-[140px]" title={video.id}>
                          {video.id.substring(0, 8)}...{video.id.substring(video.id.length - 6)}
                        </span>
                        {video.dateUploaded && (
                          <span>
                            {new Date(video.dateUploaded).toLocaleDateString(undefined, {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Action Bar */}
                    <div className="pt-3 mt-2 border-t border-zinc-900 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={(e) => handleOpenPreview(video, e)}
                        className="p-1.5 text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:text-stone-100 hover:dark:bg-[#181824] bg-stone-100 rounded-lg transition-colors text-xs flex items-center gap-1"
                        title="Staff Preview"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span className="text-[11px]">Preview</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleInitiateSelect(video)}
                        className={cn(
                          "px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5",
                          isCurrent
                            ? "bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30"
                            : "bg-amber-500 hover:bg-amber-400 text-zinc-950 shadow-sm"
                        )}
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>{isCurrent ? "Re-Select" : "Select Video"}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination Controls */}
          {totalItems > 0 && (
            <div className="flex items-center justify-between pt-3 border-t dark:border-[#272732] border-stone-200 text-xs text-stone-500 dark:text-stone-400">
              <span className="font-mono">
                Showing {Math.min((currentPage - 1) * itemsPerPage + 1, totalItems)}–
                {Math.min(currentPage * itemsPerPage, totalItems)} of {totalItems} videos
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentPage <= 1 || isLoading}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1.5 rounded-lg dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 text-stone-700 dark:text-stone-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <span className="font-mono px-2">
                  Page {currentPage} of {totalPages}
                </span>

                <button
                  type="button"
                  disabled={currentPage >= totalPages || isLoading}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1.5 rounded-lg dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 text-stone-700 dark:text-stone-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Staff Video Preview Sub-Modal */}
      {previewingVideo && (
        <Modal
          isOpen={Boolean(previewingVideo)}
          onClose={handleClosePreview}
          title={`Staff Preview: ${previewingVideo.title}`}
          description={`Bunny GUID: ${previewingVideo.id} • Duration: ${formatTime(previewingVideo.length)}`}
          maxWidth="max-w-4xl"
        >
          <div className="space-y-4">
            <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black border dark:border-[#272732] border-stone-200 flex items-center justify-center">
              {isPreviewLoading ? (
                <div className="flex flex-col items-center gap-2 text-stone-500 dark:text-stone-400">
                  <RefreshCw className="w-6 h-6 animate-spin text-amber-500" />
                  <span className="text-xs font-mono">Generating secure signed embed URL...</span>
                </div>
              ) : previewError ? (
                <div className="p-6 text-center space-y-2">
                  <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
                  <p className="text-xs text-rose-300">{previewError}</p>
                </div>
              ) : previewEmbedUrl ? (
                <iframe
                  src={previewEmbedUrl}
                  title={previewingVideo.title}
                  className="w-full h-full border-0"
                  allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture;"
                  allowFullScreen
                />
              ) : null}
            </div>

            <div className="flex items-center justify-between pt-2 border-t dark:border-[#272732] border-stone-200 text-xs">
              <span className="text-stone-400 dark:text-stone-500 font-mono text-[11px]">
                Authorized staff preview token (expires in 5 minutes)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClosePreview}
                  className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 rounded-lg font-medium transition-colors"
                >
                  Close Preview
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const vid = previewingVideo;
                    handleClosePreview();
                    handleInitiateSelect(vid);
                  }}
                  className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white font-bold rounded-lg transition-colors flex items-center gap-1.5"
                >
                  <Link2 className="w-4 h-4" />
                  <span>Attach This Video</span>
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Duplicate Assignment Confirmation Dialog */}
      {pendingSelection && (
        <Modal
          isOpen={Boolean(pendingSelection)}
          onClose={() => setPendingSelection(null)}
          title="Duplicate Video Assignment Warning"
          description="This Bunny Stream video is already assigned to another lecture."
          maxWidth="max-w-lg"
        >
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-600/40 space-y-2">
              <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Video Already in Use</span>
              </div>
              <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
                <strong>&quot;{pendingSelection.title}&quot;</strong> is currently attached to:
              </p>
              <ul className="list-disc list-inside text-xs text-amber-200/90 pl-1 space-y-1">
                {pendingSelection.assignedLectures?.map((lec, i) => (
                  <li key={i}>
                    Course: <strong>{lec.courseTitle}</strong> → Section: {lec.sectionTitle} →{" "}
                    Lecture: <strong>{lec.lectureTitle}</strong>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 pt-1">
                Attaching the same video to multiple lectures is permitted, but ensure this is intentional before proceeding.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setPendingSelection(null)}
                className="px-4 py-2 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-xs font-medium text-stone-700 dark:text-stone-300 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDuplicateSelection}
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-zinc-950 transition-colors flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Confirm & Attach Video</span>
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
