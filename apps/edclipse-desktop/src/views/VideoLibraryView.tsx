import React, { useState, useEffect, useCallback } from "react";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { SearchInput } from "../components/ui/SearchInput";
import { Select } from "../components/ui/Select";
import { Skeleton } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { PermissionDeniedState } from "../components/ui/PermissionDeniedState";
import { VideoPreviewModal } from "../components/VideoPreviewModal";
import { VideoDetailsModal } from "../components/VideoDetailsModal";
import { VideoUploadModal } from "../components/VideoUploadModal";
import {
  DesktopVideoItem,
  DesktopSession,
  VideoLibraryFilterOptions,
  UploadHistoryEntry,
} from "../types";
import {
  fetchVideoLibrary,
  PermissionDeniedError,
  DeviceRevokedError,
  SessionExpiredError,
  RateLimitError,
} from "../services/desktopVideo";
import {
  Video,
  Play,
  Info,
  RefreshCw,
  LayoutGrid,
  List,
  HardDrive,
  AlertTriangle,
  Subtitles,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Upload,
  History,
} from "lucide-react";

export interface VideoLibraryViewProps {
  session: DesktopSession | null;
  onSessionUpdate?: (updated: DesktopSession) => void;
  onNavigateStudio?: () => void;
  onNavigateHome?: () => void;
}

export const VideoLibraryView: React.FC<VideoLibraryViewProps> = ({
  session,
  onSessionUpdate,
  onNavigateStudio,
  onNavigateHome,
}) => {
  // Check RBAC 4.0 capability first
  const canBrowseVideos = Boolean(session?.capabilities?.["content.curriculum.video.browse"]);

  // Filter & Search State with persistence across view switches
  const [searchTerm, setSearchTermState] = useState<string>(() => {
    try {
      return localStorage.getItem("edclipse_media_search") || "";
    } catch {
      return "";
    }
  });

  const setSearchTerm = (term: string) => {
    setSearchTermState(term);
    try {
      localStorage.setItem("edclipse_media_search", term);
    } catch {}
  };

  const [debouncedSearch, setDebouncedSearch] = useState<string>(() => {
    try {
      return localStorage.getItem("edclipse_media_search") || "";
    } catch {
      return "";
    }
  });

  const [statusFilter, setStatusFilterState] = useState<
    "ALL" | "READY" | "PROCESSING" | "UPLOADING" | "FAILED" | "ASSIGNED" | "UNASSIGNED"
  >(() => {
    try {
      return (localStorage.getItem("edclipse_media_status") as any) || "ALL";
    } catch {
      return "ALL";
    }
  });

  const setStatusFilter = (status: "ALL" | "READY" | "PROCESSING" | "UPLOADING" | "FAILED" | "ASSIGNED" | "UNASSIGNED") => {
    setStatusFilterState(status);
    try {
      localStorage.setItem("edclipse_media_status", status);
    } catch {}
  };

  const [orderBy, setOrderByState] = useState<string>(() => {
    try {
      return localStorage.getItem("edclipse_media_orderBy") || "dateUploaded";
    } catch {
      return "dateUploaded";
    }
  });

  const setOrderBy = (order: string) => {
    setOrderByState(order);
    try {
      localStorage.setItem("edclipse_media_orderBy", order);
    } catch {}
  };

  const [page, setPageState] = useState<number>(() => {
    try {
      const p = parseInt(localStorage.getItem("edclipse_media_page") || "1", 10);
      return isNaN(p) || p < 1 ? 1 : p;
    } catch {
      return 1;
    }
  });

  const setPage = (p: number | ((prev: number) => number)) => {
    setPageState((prev) => {
      const next = typeof p === "function" ? p(prev) : p;
      try {
        localStorage.setItem("edclipse_media_page", String(next));
      } catch {}
      return next;
    });
  };

  const [itemsPerPage, setItemsPerPageState] = useState<number>(() => {
    try {
      const saved = localStorage.getItem("edclipse_media_pageSize");
      return saved ? parseInt(saved, 10) : 20;
    } catch {
      return 20;
    }
  });

  const setItemsPerPage = (size: number) => {
    setItemsPerPageState(size);
    try {
      localStorage.setItem("edclipse_media_pageSize", String(size));
    } catch {}
  };

  const [viewMode, setViewModeState] = useState<"grid" | "table">(() => {
    if (typeof window !== "undefined" && window.location.hash.includes("view_table")) {
      return "table";
    }
    try {
      return (localStorage.getItem("edclipse_media_viewMode") as "grid" | "table") || "grid";
    } catch {
      return "grid";
    }
  });

  const setViewMode = (mode: "grid" | "table") => {
    setViewModeState(mode);
    try {
      localStorage.setItem("edclipse_media_viewMode", mode);
    } catch {}
  };

  // Data & Lifecycle State
  const [videos, setVideos] = useState<DesktopVideoItem[]>([]);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [libraryId, setLibraryId] = useState<string>("763761");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [permissionError, setPermissionError] = useState<string | null>(null);

  // Modal State
  const [previewVideo, setPreviewVideo] = useState<DesktopVideoItem | null>(null);
  const [detailsVideo, setDetailsVideo] = useState<DesktopVideoItem | null>(null);
  const [isUploadOpen, setIsUploadOpen] = useState<boolean>(() => {
    return typeof window !== "undefined" && window.location.hash.includes("demo_upload=1");
  });
  const [uploadHistory, setUploadHistory] = useState<UploadHistoryEntry[]>([]);
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(() => {
    return typeof window !== "undefined" && window.location.hash.includes("demo_upload_history=1");
  });

  // Fallback image error tracker
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});

  // Debounce search input (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      if (searchTerm !== debouncedSearch) {
        setPage(1); // Reset to page 1 only on actual search term change
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm, debouncedSearch]);

  // Load Videos from Gateway
  const loadVideos = useCallback(
    async (bypassCache = false) => {
      if (!session || !canBrowseVideos) return;

      setIsLoading(true);
      setError(null);
      setPermissionError(null);

      const filterOptions: VideoLibraryFilterOptions = {
        page,
        itemsPerPage,
        search: debouncedSearch.trim() || undefined,
        status: statusFilter,
        orderBy,
      };

      try {
        const result = await fetchVideoLibrary(
          filterOptions,
          session,
          onSessionUpdate,
          undefined,
          bypassCache
        );

        if (result.success) {
          setVideos(result.items || []);
          setTotalItems(result.totalItems || 0);
          if (result.libraryId) {
            setLibraryId(result.libraryId);
          }
          if (typeof window !== "undefined" && window.location.hash.includes("demo_details=1") && result.items?.[0]) {
            setDetailsVideo(result.items[0]);
          } else if (typeof window !== "undefined" && window.location.hash.includes("demo_preview=1") && result.items?.[0]) {
            setPreviewVideo(result.items[0]);
          }
        } else {
          setError(result.error || "Failed to load video library from server.");
        }
      } catch (err: any) {
        if (err instanceof PermissionDeniedError) {
          setPermissionError(err.capability);
        } else if (err instanceof RateLimitError) {
          setError(`Rate limit reached. Please wait ${Math.ceil((err.retryAfterMs || 60000) / 1000)}s.`);
        } else if (err instanceof DeviceRevokedError) {
          setError("Device trust revoked by administrator.");
        } else if (err instanceof SessionExpiredError) {
          setError("Desktop staff session expired. Please sign in again.");
        } else {
          setError(err?.message || "Failed to connect to video gateway.");
        }
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [session?.accessToken, canBrowseVideos, page, itemsPerPage, debouncedSearch, statusFilter, orderBy]
  );

  useEffect(() => {
    loadVideos(false);
  }, [loadVideos]);

  // Handle environment change (flush list and reload for new target)
  useEffect(() => {
    const handleEnvChanged = () => {
      setVideos([]);
      setTotalItems(0);
      loadVideos(true);
    };
    window.addEventListener("edclipse:environment-changed", handleEnvChanged);
    return () => window.removeEventListener("edclipse:environment-changed", handleEnvChanged);
  }, [loadVideos]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    loadVideos(true);
  };


  // Format Duration helper
  const formatDuration = (seconds: number): string => {
    if (!seconds || seconds <= 0) return "--:--";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hrs > 0) {
      return `${hrs}:${String(remMins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${mins}:${String(secs).padStart(2, "0")}`;
  };

  // Format Bytes helper
  const formatBytes = (bytes: number): string => {
    if (!bytes || bytes <= 0) return "0 MB";
    const mb = bytes / (1024 * 1024);
    if (mb < 1000) return `${mb.toFixed(1)} MB`;
    return `${(mb / 1024).toFixed(2)} GB`;
  };

  // Format Date helper
  const formatDate = (iso: string): string => {
    try {
      return new Date(iso).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    } catch {
      return iso;
    }
  };

  // If permission is denied via RBAC 4.0 check
  if (!canBrowseVideos || permissionError) {
    return (
      <div className="py-12">
        <PermissionDeniedState
          requiredCapability="content.curriculum.video.browse"
          moduleName="Bunny Stream Video Library"
          onBack={onNavigateHome}
        />
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const startRange = (page - 1) * itemsPerPage + 1;
  const endRange = Math.min(page * itemsPerPage, totalItems);

  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      {/* Top Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-border-base">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-brand/10 text-brand flex items-center justify-center">
              <Video className="w-4 h-4" />
            </div>
            <h1 className="text-lg font-bold text-content-primary">Bunny Stream Video Library</h1>
            <Badge variant="brand" size="sm">
              Library #{libraryId}
            </Badge>
          </div>
          <p className="text-xs text-content-secondary mt-1">
            Cloud media asset explorer, transcoding monitor, and lecture assignment auditor.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Total Badge */}
          <Badge variant="neutral" size="md">
            {totalItems.toLocaleString()} {totalItems === 1 ? "Video" : "Videos"}
          </Badge>

          {/* Grid / Table Toggle */}
          <div className="flex items-center bg-surface-elevated rounded-xl p-0.5 border border-border-base">
            <button
              onClick={() => setViewMode("grid")}
              className={`p-1.5 rounded-lg text-xs font-medium transition-colors ${
                viewMode === "grid"
                  ? "bg-surface text-brand shadow-xs"
                  : "text-content-secondary hover:text-content-primary"
              }`}
              title="Grid View"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode("table")}
              className={`p-1.5 rounded-lg text-xs font-medium transition-colors ${
                viewMode === "table"
                  ? "bg-surface text-brand shadow-xs"
                  : "text-content-secondary hover:text-content-primary"
              }`}
              title="Table View"
            >
              <List className="w-4 h-4" />
            </button>
          </div>

          {/* Refresh Button */}
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRefresh}
            isLoading={isRefreshing}
            leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />}
          >
            Refresh
          </Button>

          {/* Upload History Button (if items exist) */}
          {uploadHistory.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsHistoryOpen(true)}
              leftIcon={<History className="w-3.5 h-3.5 text-content-muted" />}
            >
              History ({uploadHistory.length})
            </Button>
          )}

          {/* Upload Video Button */}
          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsUploadOpen(true)}
            leftIcon={<Upload className="w-3.5 h-3.5" />}
          >
            Upload Video
          </Button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <Card noPadding className="p-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          {/* Search Box */}
          <div className="lg:col-span-5">
            <SearchInput
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search videos by title or GUID..."
              onClear={() => setSearchTerm("")}
            />
          </div>

          {/* Status Filter */}
          <div className="lg:col-span-3">
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as any);
                setPage(1);
              }}
              options={[
                { value: "ALL", label: "All Statuses" },
                { value: "READY", label: "Ready (Transcoded)" },
                { value: "PROCESSING", label: "Processing" },
                { value: "UPLOADING", label: "Uploading" },
                { value: "FAILED", label: "Failed" },
                { value: "ASSIGNED", label: "Assigned to Lecture" },
                { value: "UNASSIGNED", label: "Unassigned Assets" },
              ]}
            />
          </div>

          {/* Order By Filter */}
          <div className="lg:col-span-2">
            <Select
              value={orderBy}
              onChange={(e) => {
                setOrderBy(e.target.value);
                setPage(1);
              }}
              options={[
                { value: "dateUploaded", label: "Newest First" },
                { value: "title", label: "Title (A-Z)" },
              ]}
            />
          </div>

          {/* Items Per Page */}
          <div className="lg:col-span-2">
            <Select
              value={String(itemsPerPage)}
              onChange={(e) => {
                setItemsPerPage(Number(e.target.value));
                setPage(1);
              }}
              options={[
                { value: "10", label: "10 per page" },
                { value: "20", label: "20 per page" },
                { value: "50", label: "50 per page" },
                { value: "100", label: "100 per page" },
              ]}
            />
          </div>
        </div>
      </Card>

      {/* Content Rendering */}
      {isLoading ? (
        viewMode === "grid" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Card key={i} noPadding className="overflow-hidden">
                <Skeleton className="w-full aspect-video" />
                <div className="p-3.5 space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                  <div className="flex justify-between pt-2">
                    <Skeleton className="h-6 w-16" />
                    <Skeleton className="h-6 w-16" />
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <Card noPadding className="p-4 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </Card>
        )
      ) : error ? (
        <Card className="text-center py-10 bg-rose-500/5 border-rose-500/30">
          <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto mb-2" />
          <h3 className="text-sm font-bold text-content-primary mb-1">Failed to Load Video Library</h3>
          <p className="text-xs text-content-secondary max-w-md mx-auto mb-4">{error}</p>
          <Button variant="secondary" size="sm" onClick={() => loadVideos(true)}>
            Try Again
          </Button>
        </Card>
      ) : videos.length === 0 ? (
        <EmptyState
          icon={<Video className="w-6 h-6" />}
          title="No Video Assets Found"
          description={
            debouncedSearch || statusFilter !== "ALL"
              ? "No videos matched your filter criteria. Try adjusting your search query or status filter."
              : "No video files were returned from Bunny Stream library #763761."
          }
          action={
            debouncedSearch || statusFilter !== "ALL" ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearchTerm("");
                  setStatusFilter("ALL");
                  setPage(1);
                }}
              >
                Reset All Filters
              </Button>
            ) : undefined
          }
        />
      ) : viewMode === "grid" ? (
        /* Grid View Layout */
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {videos.map((vid) => {
            const hasImgError = imageErrors[vid.id];
            return (
              <Card
                key={vid.id}
                noPadding
                className="overflow-hidden hover:border-brand/40 transition-all flex flex-col group bg-surface"
              >
                {/* Thumbnail Header */}
                <div className="relative w-full aspect-video bg-black overflow-hidden flex items-center justify-center">
                  {!hasImgError && vid.thumbnailUrl ? (
                    <img
                      src={vid.thumbnailUrl}
                      alt={vid.title}
                      loading="lazy"
                      onError={() =>
                        setImageErrors((prev) => ({ ...prev, [vid.id]: true }))
                      }
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-content-muted gap-1">
                      <Video className="w-8 h-8 opacity-40" />
                      <span className="text-[10px] font-mono">No Thumbnail</span>
                    </div>
                  )}

                  {/* Duration Monospace Overlay */}
                  <span className="absolute bottom-2 right-2 bg-black/80 text-white font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded shadow-sm">
                    {formatDuration(vid.length)}
                  </span>

                  {/* Status Overlay */}
                  <div className="absolute top-2 left-2">
                    <Badge
                      variant={
                        vid.status === "READY"
                          ? "success"
                          : vid.status === "PROCESSING"
                          ? "info"
                          : vid.status === "FAILED"
                          ? "danger"
                          : "warning"
                      }
                      size="sm"
                      dot
                    >
                      {vid.status}
                    </Badge>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-3.5 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <h3
                      className="text-xs font-bold text-content-primary line-clamp-2 leading-snug"
                      title={vid.title}
                    >
                      {vid.title}
                    </h3>
                    <p className="text-[10px] font-mono text-content-muted mt-1 truncate" title={vid.id}>
                      GUID: {vid.id}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-content-secondary border-t border-border-subtle pt-2">
                      <span className="flex items-center gap-1">
                        <HardDrive className="w-3 h-3 text-content-muted" />
                        {formatBytes(vid.storageSize)}
                      </span>
                      <span>{formatDate(vid.dateUploaded)}</span>
                    </div>

                    {/* Assignment Pill */}
                    <div className="flex items-center justify-between gap-2">
                      {vid.isAssigned ? (
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Badge
                            variant={vid.assignedCount > 1 ? "warning" : "neutral"}
                            size="sm"
                            className="truncate"
                          >
                            <BookOpen className="w-3 h-3" />
                            {vid.assignedCount > 1
                              ? `${vid.assignedCount} Lectures`
                              : vid.assignedLectures[0]?.courseTitle || "1 Lecture"}
                          </Badge>
                        </div>
                      ) : (
                        <Badge variant="brand" size="sm">
                          Unassigned
                        </Badge>
                      )}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-border-subtle">
                    <Button
                      variant="primary"
                      size="sm"
                      leftIcon={<Play className="w-3 h-3 fill-current" />}
                      onClick={() => setPreviewVideo(vid)}
                    >
                      Preview
                    </Button>

                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<Info className="w-3 h-3" />}
                      onClick={() => setDetailsVideo(vid)}
                    >
                      Details
                    </Button>

                    {onNavigateStudio && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="col-span-2 text-content-secondary hover:text-brand"
                        leftIcon={<Subtitles className="w-3 h-3" />}
                        onClick={onNavigateStudio}
                        title="Transcribe in AI Subtitle Studio"
                      >
                        Transcribe in Studio
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        /* Table / List View Layout */
        <Card noPadding className="overflow-hidden bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-surface-elevated/70 border-b border-border-base text-content-secondary font-semibold text-[11px] uppercase tracking-wider">
                  <th className="py-3 px-4">Asset Title & GUID</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Duration</th>
                  <th className="py-3 px-4">Size</th>
                  <th className="py-3 px-4">Uploaded</th>
                  <th className="py-3 px-4">Lecture Linkage</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {videos.map((vid) => (
                  <tr
                    key={vid.id}
                    className="hover:bg-surface-subtle/50 transition-colors group"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-8 rounded bg-black shrink-0 overflow-hidden flex items-center justify-center">
                          {vid.thumbnailUrl && !imageErrors[vid.id] ? (
                            <img
                              src={vid.thumbnailUrl}
                              alt=""
                              className="w-full h-full object-cover"
                              onError={() =>
                                setImageErrors((prev) => ({ ...prev, [vid.id]: true }))
                              }
                            />
                          ) : (
                            <Video className="w-4 h-4 text-content-muted" />
                          )}
                        </div>
                        <div className="min-w-0 max-w-sm">
                          <p className="font-bold text-content-primary truncate" title={vid.title}>
                            {vid.title}
                          </p>
                          <p className="font-mono text-[10px] text-content-muted truncate" title={vid.id}>
                            {vid.id}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap">
                      <Badge
                        variant={
                          vid.status === "READY"
                            ? "success"
                            : vid.status === "PROCESSING"
                            ? "info"
                            : vid.status === "FAILED"
                            ? "danger"
                            : "warning"
                        }
                        size="sm"
                        dot
                      >
                        {vid.status}
                      </Badge>
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap font-mono">
                      {formatDuration(vid.length)}
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap font-mono text-content-secondary">
                      {formatBytes(vid.storageSize)}
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap text-content-secondary">
                      {formatDate(vid.dateUploaded)}
                    </td>

                    <td className="py-3 px-4">
                      {vid.isAssigned ? (
                        <div className="flex items-center gap-1.5">
                          <Badge
                            variant={vid.assignedCount > 1 ? "warning" : "neutral"}
                            size="sm"
                          >
                            {vid.assignedCount > 1
                              ? `Shared (${vid.assignedCount})`
                              : vid.assignedLectures[0]?.courseTitle || "Linked"}
                          </Badge>
                        </div>
                      ) : (
                        <span className="text-[11px] text-content-muted">Unassigned</span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          leftIcon={<Play className="w-3 h-3 fill-current" />}
                          onClick={() => setPreviewVideo(vid)}
                          title="Preview Video"
                        >
                          Play
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          leftIcon={<Info className="w-3 h-3" />}
                          onClick={() => setDetailsVideo(vid)}
                          title="View Details"
                        >
                          Details
                        </Button>
                        {onNavigateStudio && (
                          <Button
                            variant="ghost"
                            size="sm"
                            leftIcon={<Subtitles className="w-3 h-3" />}
                            onClick={onNavigateStudio}
                            title="Transcribe in Studio"
                          >
                            Studio
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Pagination Bar */}
      {totalItems > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 text-xs text-content-secondary">
          <p>
            Showing <strong className="text-content-primary">{startRange}</strong> to{" "}
            <strong className="text-content-primary">{endRange}</strong> of{" "}
            <strong className="text-content-primary">{totalItems.toLocaleString()}</strong> videos
          </p>

          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1 || isLoading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              leftIcon={<ChevronLeft className="w-3.5 h-3.5" />}
            >
              Previous
            </Button>

            <span className="px-3 py-1 font-mono text-content-primary bg-surface-elevated rounded-lg border border-border-base">
              Page {page} of {totalPages}
            </span>

            <Button
              variant="secondary"
              size="sm"
              disabled={page >= totalPages || isLoading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              rightIcon={<ChevronRight className="w-3.5 h-3.5" />}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      {/* Interactive Modals */}
      <VideoPreviewModal
        video={previewVideo}
        isOpen={Boolean(previewVideo)}
        onClose={() => setPreviewVideo(null)}
        session={session}
        onSessionUpdate={onSessionUpdate}
      />

      <VideoDetailsModal
        video={detailsVideo}
        isOpen={Boolean(detailsVideo)}
        onClose={() => setDetailsVideo(null)}
        onOpenPreview={(vid) => setPreviewVideo(vid)}
      />

      {/* Resumable Video Upload Modal */}
      <VideoUploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        session={session}
        onSessionUpdate={onSessionUpdate}
        onUploadSuccess={(entry) => {
          setUploadHistory((prev) => [entry, ...prev]);
          loadVideos(true);
        }}
        onOpenStudioWithGuid={() => {
          onNavigateStudio?.();
        }}
      />

      {/* Upload History Modal */}
      {isHistoryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 animate-in fade-in duration-150">
          <div className="w-full max-w-lg bg-surface border border-border-base rounded-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-border-subtle">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-brand" />
                <h3 className="text-sm font-bold text-content-primary">Upload History (This Session)</h3>
              </div>
              <button
                onClick={() => setIsHistoryOpen(false)}
                className="p-1 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-elevated transition-colors cursor-pointer"
              >
                &times;
              </button>
            </div>
            <div className="p-5 max-h-96 overflow-y-auto space-y-2.5">
              {uploadHistory.length === 0 ? (
                <p className="text-xs text-content-muted py-6 text-center">No uploads performed during this session.</p>
              ) : (
                uploadHistory.map((h) => (
                  <div
                    key={h.id}
                    className="p-3 rounded-xl bg-surface-elevated border border-border-subtle flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-content-primary truncate">{h.title}</p>
                      <p className="text-[11px] text-content-muted mt-0.5 truncate font-mono">
                        GUID: {h.videoId} &bull; {(h.fileSize / (1024 * 1024)).toFixed(1)} MB
                      </p>
                    </div>
                    <Badge variant={h.status === "completed" ? "success" : "danger"} size="sm">
                      {h.status.toUpperCase()}
                    </Badge>
                  </div>
                ))
              )}
            </div>
            <div className="p-4 border-t border-border-subtle flex justify-end">
              <Button variant="secondary" size="sm" onClick={() => setIsHistoryOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
