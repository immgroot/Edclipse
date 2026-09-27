"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Bookmark,
  CheckCircle2,
  FileText,
  Download,
  Info,
  Layers,
  Menu,
  PanelRightClose,
  PanelRightOpen,
  Keyboard,
  ExternalLink,
  Eye,
  Paperclip,
} from "lucide-react";
import { CourseData, LectureItemData, SessionUser, AttachmentData } from "@/lib/types";
import { VideoPlayer, PlayerEngineType } from "@/components/player/VideoPlayer";
import { CourseSidebar } from "@/components/player/CourseSidebar";
import { LectureNotes } from "@/components/player/LectureNotes";
import { AttachmentViewerModal } from "@/components/player/AttachmentViewerModal";
import { useToast } from "@/components/ui/Toast";

interface LearnPlayerClientProps {
  slug: string;
  lectureId: string;
  user: SessionUser | null;
  watermarkEnabled?: boolean;
}

export function LearnPlayerClient({
  slug,
  lectureId,
  user,
  watermarkEnabled = true,
}: LearnPlayerClientProps) {
  const router = useRouter();
  const { success, error } = useToast();

  const [course, setCourse] = useState<CourseData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<"overview" | "notes" | "shortcuts">("overview");
  const [autoplayNext, setAutoplayNext] = useState(true);
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [isTogglingBookmark, setIsTogglingBookmark] = useState(false);
  const [viewingAttachment, setViewingAttachment] = useState<AttachmentData | null>(null);

  // Load course details and lectures
  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(`/api/courses/${slug}`, { cache: "no-store" });
        if (!res.ok) {
          error("Failed to load lecture content.");
          return;
        }
        const data = await res.json();
        setCourse(data.course);
      } catch {
        error("Network error loading lecture.");
      } finally {
        setIsLoading(false);
      }
    }
    load();
  }, [slug]);

  // Flattened lecture sequence for seamless next/previous navigation across sections
  const flatLectures = useMemo(() => {
    if (!course?.sections) return [];
    const list: {
      lecture: LectureItemData;
      sectionTitle: string;
      sectionIndex: number;
    }[] = [];

    course.sections.forEach((sec, sIdx) => {
      sec.lectures.forEach((lec) => {
        list.push({
          lecture: lec,
          sectionTitle: sec.title,
          sectionIndex: sIdx,
        });
      });
    });

    return list;
  }, [course]);

  // Find current lecture index
  const currentIndex = useMemo(() => {
    return flatLectures.findIndex((item) => item.lecture.id === lectureId);
  }, [flatLectures, lectureId]);

  const currentItem = currentIndex !== -1 ? flatLectures[currentIndex] : null;
  const currentLecture = currentItem?.lecture;

  // Previous and Next lecture references
  const prevLecture = currentIndex > 0 ? flatLectures[currentIndex - 1].lecture : null;
  const nextLecture =
    currentIndex !== -1 && currentIndex < flatLectures.length - 1
      ? flatLectures[currentIndex + 1].lecture
      : null;

  // Sync bookmark state
  useEffect(() => {
    if (currentLecture) {
      setIsBookmarked(Boolean(currentLecture.isBookmarked));
    }
  }, [currentLecture]);

  // Dynamic player options based on authoritative lecture provider availability
  const providerAvailability = useMemo(() => {
    if (!currentLecture) {
      return {
        hasBunny: false,
        hasGoogle: false,
        effectiveEngine: "google-embed" as PlayerEngineType,
        options: [] as Array<{ id: PlayerEngineType; label: string; available: boolean }>,
        isPlayable: false,
      };
    }

    const hasBunny = Boolean(
      currentLecture.hasBunnySource ??
      (currentLecture.videoProvider === "bunny" ||
        currentLecture.bunnyVideoId ||
        (currentLecture.videoMetadata && currentLecture.videoMetadata.includes("bunny")))
    );

    const hasGoogle = Boolean(
      currentLecture.hasGoogleSource ??
      (currentLecture.videoProvider === "google-drive" ||
        currentLecture.googleDriveId ||
        (currentLecture.videoUrl &&
          (currentLecture.videoUrl.includes("drive.google.com") ||
            currentLecture.videoUrl.includes("/file/d/"))))
    );

    const options: Array<{ id: PlayerEngineType; label: string; available: boolean }> = [
      { id: "bunny-embed", label: "Bunny Stream", available: hasBunny },
      { id: "google-embed", label: "Google Drive", available: hasGoogle },
    ];

    let preferred: PlayerEngineType | null = null;
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("edclipse_preferred_player") as PlayerEngineType | null;
      if (saved === "google-embed" || saved === "bunny-embed") {
        preferred = saved;
      }
    }

    let effective: PlayerEngineType = "google-embed";
    if (hasBunny && hasGoogle) {
      effective = preferred === "google-embed" ? "google-embed" : "bunny-embed";
    } else if (hasBunny) {
      effective = "bunny-embed";
    } else if (hasGoogle) {
      effective = "google-embed";
    }

    return {
      hasBunny,
      hasGoogle,
      effectiveEngine: effective,
      options,
      isPlayable: hasBunny || hasGoogle,
    };
  }, [currentLecture]);

  const availableEngines = providerAvailability.options;
  const [selectedEngine, setSelectedEngine] = useState<PlayerEngineType | null>(null);

  // Effective engine: availability ALWAYS wins over remembered preference
  const effectiveEngine = useMemo(() => {
    if (
      selectedEngine &&
      ((selectedEngine === "bunny-embed" && providerAvailability.hasBunny) ||
        (selectedEngine === "google-embed" && providerAvailability.hasGoogle))
    ) {
      return selectedEngine;
    }
    return providerAvailability.effectiveEngine;
  }, [selectedEngine, providerAvailability]);

  const handleSelectEngine = (engine: PlayerEngineType) => {
    if (engine === "bunny-embed" && !providerAvailability.hasBunny) return;
    if (engine === "google-embed" && !providerAvailability.hasGoogle) return;

    setSelectedEngine(engine);
    if (typeof window !== "undefined") {
      localStorage.setItem("edclipse_preferred_player", engine);
    }
  };

  const handleNextLecture = () => {
    if (nextLecture) {
      router.push(`/learn/${slug}/${nextLecture.id}`);
    }
  };

  const handlePrevLecture = () => {
    if (prevLecture) {
      router.push(`/learn/${slug}/${prevLecture.id}`);
    }
  };

  const handleToggleBookmark = async () => {
    if (!course || !currentLecture || isTogglingBookmark) return;
    setIsTogglingBookmark(true);

    try {
      const res = await fetch("/api/bookmarks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: course.id,
          lectureId: currentLecture.id,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setIsBookmarked(data.isBookmarked);
        success(data.isBookmarked ? "Lecture bookmarked" : "Bookmark removed");
      }
    } catch {
      error("Failed to update bookmark");
    } finally {
      setIsTogglingBookmark(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-screen">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-violet-500/30 border-t-violet-500 rounded-full animate-spin" />
          <span className="text-xs text-zinc-400 font-mono">Loading player...</span>
        </div>
      </div>
    );
  }

  if (!course || !currentLecture) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
        <p className="text-sm text-rose-400">Lecture not found or removed.</p>
        <Link
          href={`/courses/${slug}`}
          className="text-xs text-violet-400 hover:text-violet-300 flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Return to Course Overview</span>
        </Link>
      </div>
    );
  }

    // Check if current lecture is completed
    const isLectureDone = Boolean(currentLecture.progress?.completed);

    const handleMarkLectureDone = async () => {
      if (isLectureDone || !course || !currentLecture) return;
      try {
        const res = await fetch("/api/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lectureId: currentLecture.id,
            currentPosition: Math.floor(currentLecture.duration || 100),
            duration: Math.floor(currentLecture.duration || 100),
            completed: true,
          }),
        });
        if (res.ok) {
          success("Lecture marked as completed!");
          setCourse((prev) => {
            if (!prev || !prev.sections) return prev;
            return {
              ...prev,
              sections: prev.sections.map((sec) => ({
                ...sec,
                lectures: sec.lectures.map((lec) => {
                  if (lec.id === currentLecture.id) {
                    return {
                      ...lec,
                      progress: {
                        ...(lec.progress || {
                          currentPosition: 0,
                          duration: lec.duration,
                          lastWatchedAt: new Date().toISOString(),
                        }),
                        completed: true,
                      },
                    };
                  }
                  return lec;
                }),
              })),
            };
          });
        }
      } catch {
        error("Failed to mark lecture as completed");
      }
    };

    return (
      <div className="flex-1 flex flex-col min-h-screen bg-[#09090b]">
        {/* 1. Player Top Bar */}
        <header className="sticky top-0 z-30 h-14 border-b border-zinc-800 bg-zinc-950/95 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between shrink-0 select-none">
          {/* Left: Back Link & Course Title */}
          <div className="flex items-center gap-4 min-w-0">
            <Link
              href={`/courses/${slug}`}
              className="flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-100 transition-colors shrink-0"
              title="Back to syllabus"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Course Syllabus</span>
            </Link>

            <span className="text-zinc-700 hidden sm:inline">|</span>

            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-semibold text-zinc-200 truncate">
                {course.title}
              </span>
            </div>
          </div>

          {/* Right: Autoplay toggle & Sidebar toggle */}
          <div className="flex items-center gap-3 shrink-0">
            {/* Autoplay Next Switch */}
            <label className="hidden sm:flex items-center gap-2 text-xs text-zinc-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoplayNext}
                onChange={(e) => setAutoplayNext(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-zinc-700 bg-zinc-800 text-violet-600 accent-violet-600"
              />
              <span>Autoplay next</span>
            </label>

            {/* Toggle Sidebar */}
            <button
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 transition-colors"
              title={isSidebarOpen ? "Collapse course sidebar" : "Expand course sidebar"}
            >
              {isSidebarOpen ? (
                <PanelRightClose className="w-4 h-4" />
              ) : (
                <PanelRightOpen className="w-4 h-4" />
              )}
              <span className="hidden md:inline">
                {isSidebarOpen ? "Hide Content" : "Course Content"}
              </span>
            </button>
          </div>
        </header>

        {/* 2. Main Two-Column Body: Left Content + Sticky Right Sidebar */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 w-full relative">
          {/* Left Column: Video & Tabs area */}
          <div className="flex-1 flex flex-col min-w-0">
            {/* Video Player Container */}
            <div className="w-full bg-black/95 p-0 sm:p-3 lg:p-6 flex justify-center">
              <div className="w-full max-w-5xl">
                <VideoPlayer
                  key={currentLecture.id}
                  provider={currentLecture.videoProvider}
                  videoUrl={currentLecture.videoUrl}
                  embedUrl={currentLecture.embedUrl}
                  videoMetadata={currentLecture.videoMetadata}
                  thumbnailUrl={currentLecture.thumbnailUrl}
                  lectureId={currentLecture.id}
                  lectureTitle={currentLecture.title}
                  initialProgress={currentLecture.progress}
                  duration={currentLecture.duration}
                  autoplayNext={autoplayNext}
                  onNextLecture={handleNextLecture}
                  attachments={currentLecture.attachments || []}
                  userEmail={user?.email}
                  userName={user?.name}
                  userId={user?.userId}
                  watermarkEnabled={watermarkEnabled}
                  preferredEngine={effectiveEngine}
                  onEngineChange={handleSelectEngine}
                  onProgressUpdate={(pos, dur, comp) => {
                    if (comp) {
                      setCourse((prev) => {
                        if (!prev || !prev.sections) return prev;
                        return {
                          ...prev,
                          sections: prev.sections.map((sec) => ({
                            ...sec,
                            lectures: sec.lectures.map((lec) => {
                              if (lec.id === currentLecture.id) {
                                return {
                                  ...lec,
                                  progress: {
                                    ...(lec.progress || {
                                      currentPosition: pos,
                                      duration: dur,
                                      lastWatchedAt: new Date().toISOString(),
                                    }),
                                    completed: true,
                                  },
                                };
                              }
                              return lec;
                            }),
                          })),
                        };
                      });
                    }
                  }}
                />
              </div>
            </div>

            {/* Lecture Controls & Metadata Header */}
            <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-800">
                <div className="space-y-1 min-w-0">
                  <span className="text-xs font-mono text-violet-400">
                    {currentItem?.sectionTitle}
                  </span>
                  <h1 className="text-lg sm:text-xl font-bold text-zinc-100 break-words">
                    {currentLecture.title}
                  </h1>
                </div>

                {/* Action Buttons: 2-row mobile structure / inline desktop row */}
                {/* Row 1: [Player: Bunny ▾] [✓ Mark Done] [Save] */}
                {/* Row 2: [Previous] [Next] (Next primary) */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto shrink-0">
                  {/* Row 1 (Mobile & Desktop) */}
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    {/* Player Selector Dropdown */}
                    {(providerAvailability.hasBunny || providerAvailability.hasGoogle) && (
                      <div className="relative flex-1 sm:flex-none min-w-[120px]">
                        <select
                          value={effectiveEngine}
                          onChange={(e) => handleSelectEngine(e.target.value as PlayerEngineType)}
                          className="w-full sm:w-auto appearance-none bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 hover:border-zinc-600 text-zinc-200 text-xs font-medium rounded-lg pl-3 pr-7 py-2 min-h-[42px] sm:min-h-[36px] cursor-pointer focus:outline-none focus:ring-1 focus:ring-violet-500 transition-colors shadow-sm whitespace-nowrap"
                          title="Select video player engine"
                        >
                          <option value="bunny-embed" disabled={!providerAvailability.hasBunny} className="bg-zinc-900 text-zinc-200">
                            Player: Bunny {!providerAvailability.hasBunny ? "(Unavailable)" : ""}
                          </option>
                          <option value="google-embed" disabled={!providerAvailability.hasGoogle} className="bg-zinc-900 text-zinc-200">
                            Player: Google {!providerAvailability.hasGoogle ? "(Unavailable)" : ""}
                          </option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    )}

                    {/* ONE-WAY Mark as Done Button (Always 1 line, whitespace-nowrap) */}
                    <button
                      type="button"
                      onClick={handleMarkLectureDone}
                      disabled={isLectureDone}
                      className={`flex items-center justify-center gap-1.5 px-3 py-2 min-h-[42px] sm:min-h-[36px] text-xs font-medium rounded-lg border transition-all shrink-0 whitespace-nowrap ${
                        isLectureDone
                          ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-300 cursor-default"
                          : "bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200 active:scale-95 cursor-pointer shadow-sm"
                      }`}
                      title={
                        isLectureDone
                          ? "Lecture is marked as completed (Permanent)"
                          : "Mark this lecture as completed"
                      }
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="whitespace-nowrap">{isLectureDone ? "✓ Completed" : "✓ Mark Done"}</span>
                    </button>

                    {/* Bookmark Button */}
                    <button
                      onClick={handleToggleBookmark}
                      disabled={isTogglingBookmark}
                      className={`flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 min-h-[42px] sm:min-h-[36px] text-xs font-medium rounded-lg border transition-colors shrink-0 whitespace-nowrap ${
                        isBookmarked
                          ? "bg-amber-950/40 border-amber-600/40 text-amber-300 hover:bg-amber-950/60"
                          : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                      }`}
                      title={isBookmarked ? "Remove bookmark" : "Bookmark this lecture"}
                      aria-label={isBookmarked ? "Remove bookmark" : "Bookmark lecture"}
                    >
                      <Bookmark
                        className={`w-4 h-4 shrink-0 ${
                          isBookmarked ? "fill-amber-400 text-amber-400" : ""
                        }`}
                      />
                      <span className="whitespace-nowrap">{isBookmarked ? "Saved" : "Save"}</span>
                    </button>
                  </div>

                  {/* Row 2 (Mobile) / Desktop Continuation: Previous & Next */}
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    {/* Previous Button */}
                    <button
                      onClick={handlePrevLecture}
                      disabled={!prevLecture}
                      className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-2 min-h-[42px] sm:min-h-[36px] text-xs font-medium text-zinc-300 hover:text-white bg-zinc-900 border border-zinc-800 rounded-lg transition-colors disabled:opacity-30 disabled:pointer-events-none whitespace-nowrap"
                      title={prevLecture ? `Previous: ${prevLecture.title}` : "First lecture"}
                    >
                      <ChevronLeft className="w-4 h-4 shrink-0" />
                      <span className="whitespace-nowrap">Previous</span>
                    </button>

                    {/* Next Button */}
                    <button
                      onClick={handleNextLecture}
                      disabled={!nextLecture}
                      className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[42px] sm:min-h-[36px] text-xs font-medium text-white bg-violet-600 hover:bg-violet-500 rounded-lg shadow-md transition-colors disabled:opacity-30 disabled:pointer-events-none whitespace-nowrap"
                      title={nextLecture ? `Next: ${nextLecture.title}` : "Course finished"}
                    >
                      <span className="whitespace-nowrap">Next</span>
                      <ChevronRight className="w-4 h-4 shrink-0" />
                    </button>
                  </div>
                </div>
              </div>

            {/* Below-Player Content Tabs */}
            <div className="space-y-6">
              <div className="flex items-center gap-2 border-b border-zinc-800 pb-2 overflow-x-auto no-scrollbar scroll-smooth">
                <button
                  onClick={() => setActiveTab("overview")}
                  className={`flex items-center gap-2 px-3 py-2 sm:py-1.5 text-xs font-medium rounded-lg shrink-0 transition-colors ${
                    activeTab === "overview"
                      ? "bg-zinc-800 text-zinc-100 font-semibold"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <Info className="w-3.5 h-3.5" />
                  <span>Overview & Materials</span>
                </button>

                <button
                  onClick={() => setActiveTab("notes")}
                  className={`flex items-center gap-2 px-3 py-2 sm:py-1.5 text-xs font-medium rounded-lg shrink-0 transition-colors ${
                    activeTab === "notes"
                      ? "bg-zinc-800 text-zinc-100 font-semibold"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>My Notes</span>
                </button>

                <button
                  onClick={() => setActiveTab("shortcuts")}
                  className={`flex items-center gap-2 px-3 py-2 sm:py-1.5 text-xs font-medium rounded-lg shrink-0 transition-colors ${
                    activeTab === "shortcuts"
                      ? "bg-zinc-800 text-zinc-100 font-semibold"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <Keyboard className="w-3.5 h-3.5" />
                  <span>Shortcuts</span>
                </button>
              </div>

              {/* Tab 1: Overview & Materials */}
              {activeTab === "overview" && (
                <div className="space-y-6 animate-fade-in">
                  {currentLecture.description ? (
                    <div className="bg-zinc-900/30 border border-zinc-800/80 rounded-xl p-5">
                      <h3 className="text-xs font-mono font-medium text-zinc-400 uppercase tracking-wider mb-2">
                        Lecture Overview
                      </h3>
                      <p className="text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap">
                        {currentLecture.description}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-500 italic">
                      No additional description provided for this lecture.
                    </p>
                  )}

                  {/* Lecture Study Material Attachments */}
                  {currentLecture.attachments && currentLecture.attachments.length > 0 && (
                    <div className="space-y-3 pt-2">
                      <div className="flex items-center gap-2 text-xs font-mono font-medium text-zinc-400 uppercase tracking-wider">
                        <Paperclip className="w-3.5 h-3.5 text-violet-400" />
                        <span>Study Materials & Attachments ({currentLecture.attachments.length})</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {currentLecture.attachments.map((att) => {
                          const isPdf = att.fileType.toLowerCase() === "pdf";
                          const isText = ["txt", "log", "text", "markdown", "md", "code"].includes(att.fileType.toLowerCase());

                          return (
                            <div
                              key={att.id}
                              className="flex items-center justify-between p-3 rounded-xl bg-zinc-900/60 border border-zinc-800 hover:border-violet-500/50 transition-all group shadow-sm"
                            >
                              <div
                                onClick={() => setViewingAttachment(att)}
                                className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                              >
                                <div className="w-8 h-8 rounded-lg bg-zinc-800/80 border border-zinc-700/50 flex items-center justify-center shrink-0 group-hover:bg-violet-950/60 group-hover:border-violet-500/50 group-hover:text-violet-300 text-zinc-400 transition-colors">
                                  {isPdf ? (
                                    <FileText className="w-4 h-4 text-rose-400" />
                                  ) : isText ? (
                                    <FileText className="w-4 h-4 text-amber-400" />
                                  ) : (
                                    <Paperclip className="w-4 h-4 text-violet-400" />
                                  )}
                                </div>
                                <div className="min-w-0 pr-2">
                                  <p className="text-xs font-semibold text-zinc-200 group-hover:text-white truncate">
                                    {att.title}
                                  </p>
                                  <div className="flex items-center gap-2 text-[10px] text-zinc-500 font-mono mt-0.5">
                                    <span className="uppercase font-semibold text-zinc-400">
                                      {att.fileType}
                                    </span>
                                    {att.fileSize && (
                                      <>
                                        <span>•</span>
                                        <span>{att.fileSize}</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setViewingAttachment(att)}
                                  className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-violet-600 hover:text-white text-zinc-300 text-xs font-medium flex items-center gap-1.5 transition-colors"
                                  title="View Attachment In-App"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">View</span>
                                </button>
                                <a
                                  href={`/api/attachments/${att.id}?download=true`}
                                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
                                  title="Download File"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </a>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Tab 2: Notes */}
              {activeTab === "notes" && (
                <div className="animate-fade-in">
                  <LectureNotes
                    courseId={course.id}
                    lectureId={currentLecture.id}
                  />
                </div>
              )}

              {/* Tab 3: Shortcuts Guide */}
              {activeTab === "shortcuts" && (
                <div className="bg-zinc-900/40 border border-zinc-800 rounded-xl p-5 space-y-4 animate-fade-in">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-mono font-medium text-zinc-400 uppercase tracking-wider">
                      Player Keyboard Shortcuts
                    </h4>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-800 text-zinc-400">
                      Engine: {currentLecture.videoProvider === "google-drive" || !currentLecture.videoProvider ? "Google Drive" : "HTML5"}
                    </span>
                  </div>

                  {currentLecture.videoProvider === "google-drive" || !currentLecture.videoProvider ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between p-2.5 rounded bg-zinc-950 border border-zinc-850 text-xs">
                        <div>
                          <span className="text-zinc-200 font-medium block">Toggle Fullscreen</span>
                          <span className="text-[11px] text-zinc-500">Toggles fullscreen on entire Edclipse player wrapper with security watermark</span>
                        </div>
                        <kbd className="px-2.5 py-1 bg-zinc-800 text-zinc-200 rounded font-mono text-xs font-bold border border-zinc-700">
                          F
                        </kbd>
                      </div>

                      <div className="p-3 rounded-lg bg-zinc-950/70 border border-zinc-800/80 text-xs text-zinc-400 space-y-1.5">
                        <p className="font-semibold text-zinc-300">Google Drive Native Controls:</p>
                        <p className="text-[11px] text-zinc-400 leading-relaxed">
                          Click inside the Google Drive video frame to focus and use native controls:
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 font-mono text-[11px]">
                          <div className="flex items-center justify-between px-2 py-1 rounded bg-zinc-900 border border-zinc-800">
                            <span className="text-zinc-400">Play / Pause</span>
                            <span className="text-zinc-300 font-semibold">Space / K</span>
                          </div>
                          <div className="flex items-center justify-between px-2 py-1 rounded bg-zinc-900 border border-zinc-800">
                            <span className="text-zinc-400">Seek (5s)</span>
                            <span className="text-zinc-300 font-semibold">← / →</span>
                          </div>
                          <div className="flex items-center justify-between px-2 py-1 rounded bg-zinc-900 border border-zinc-800">
                            <span className="text-zinc-400">Mute / Unmute</span>
                            <span className="text-zinc-300 font-semibold">M</span>
                          </div>
                          <div className="flex items-center justify-between px-2 py-1 rounded bg-zinc-900 border border-zinc-800">
                            <span className="text-zinc-400">Subtitles / CC</span>
                            <span className="text-zinc-300 font-semibold">C</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="flex items-center justify-between p-2 rounded bg-zinc-950 border border-zinc-850">
                        <span className="text-zinc-400">Play / Pause</span>
                        <kbd className="px-2 py-0.5 bg-zinc-800 text-zinc-200 rounded font-mono text-[11px]">
                          Space
                        </kbd>
                      </div>
                      <div className="flex items-center justify-between p-2 rounded bg-zinc-950 border border-zinc-850">
                        <span className="text-zinc-400">Seek Backward (5s)</span>
                        <kbd className="px-2 py-0.5 bg-zinc-800 text-zinc-200 rounded font-mono text-[11px]">
                          ←
                        </kbd>
                      </div>
                      <div className="flex items-center justify-between p-2 rounded bg-zinc-950 border border-zinc-850">
                        <span className="text-zinc-400">Seek Forward (5s)</span>
                        <kbd className="px-2 py-0.5 bg-zinc-800 text-zinc-200 rounded font-mono text-[11px]">
                          →
                        </kbd>
                      </div>
                      <div className="flex items-center justify-between p-2 rounded bg-zinc-950 border border-zinc-850">
                        <span className="text-zinc-400">Toggle Fullscreen</span>
                        <kbd className="px-2 py-0.5 bg-zinc-800 text-zinc-200 rounded font-mono text-[11px]">
                          F
                        </kbd>
                      </div>
                      <div className="flex items-center justify-between p-2 rounded bg-zinc-950 border border-zinc-850">
                        <span className="text-zinc-400">Mute / Unmute</span>
                        <kbd className="px-2 py-0.5 bg-zinc-800 text-zinc-200 rounded font-mono text-[11px]">
                          M
                        </kbd>
                      </div>
                      <div className="flex items-center justify-between p-2 rounded bg-zinc-950 border border-zinc-850">
                        <span className="text-zinc-400">Toggle Captions</span>
                        <kbd className="px-2 py-0.5 bg-zinc-800 text-zinc-200 rounded font-mono text-[11px]">
                          C
                        </kbd>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Collapsible Course Content Sidebar */}
        <CourseSidebar
          courseSlug={course.slug}
          courseTitle={course.title}
          sections={course.sections || []}
          currentLectureId={currentLecture.id}
          isOpen={isSidebarOpen}
          onCloseMobile={() => setIsSidebarOpen(false)}
        />
      </div>

      {/* In-App Study Attachment Viewer */}
      <AttachmentViewerModal
        attachment={viewingAttachment}
        onClose={() => setViewingAttachment(null)}
      />
    </div>
  );
}
