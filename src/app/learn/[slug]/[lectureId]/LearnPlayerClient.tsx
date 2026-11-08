"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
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
  ExternalLink,
  Eye,
  Paperclip,
  Zap,
  Lock,
  ShieldCheck,
  ArrowRight,
} from "lucide-react";
import { CourseData, LectureItemData, SessionUser, AttachmentData } from "@/lib/types";
import { VideoPlayer, PlayerEngineType } from "@/components/player/VideoPlayer";
import { CourseSidebar } from "@/components/player/CourseSidebar";
import { LectureNotes } from "@/components/player/LectureNotes";
import { AttachmentViewerModal } from "@/components/player/AttachmentViewerModal";
import { useToast } from "@/components/ui/Toast";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { formatMoney } from "@/lib/payments/regional";

/**
 * Strict numeric parser for ?t= seek parameter.
 * - Accepts non-negative integers only (digits 0-9)
 * - Rejects malformed strings, trailing chars ("10abc"), symbols ("+10", "$10"),
 *   decimals ("10.5"), exponential notation ("1e5"), negative numbers ("-5"),
 *   special values ("NaN", "Infinity")
 * - Enforces a strict 24-hour upper ceiling (86,400 seconds)
 * - Preserves valid 0 seeks (e.g., ?t=0)
 * - Clamps accepted seek value to maxDurationSeconds when duration is known (> 0)
 */
export function parseSeekTimestamp(
  raw?: string | null,
  maxDurationSeconds?: number
): number | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = typeof raw === "string" ? raw.trim() : String(raw).trim();
  if (!trimmed) return null;

  // Strict digits-only pattern: no decimals, signs, exponents, or letters
  if (!/^\d+$/.test(trimmed)) return null;

  const parsed = parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 0) return null;

  // Enforce 24-hour ceiling (86,400 seconds)
  const MAX_SEEK_CEILING = 86400;
  if (parsed > MAX_SEEK_CEILING) return null;

  // Clamp to known lecture duration if valid and positive
  if (typeof maxDurationSeconds === "number" && maxDurationSeconds > 0) {
    return Math.min(parsed, Math.floor(maxDurationSeconds));
  }

  return parsed;
}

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
  const searchParams = useSearchParams();
  const { success, error } = useToast();
  const { isFeatureEnabled } = useSiteSettings();
  const isBookmarksEnabled = isFeatureEnabled("feature.bookmarks", true);
  const isNotesEnabled = isFeatureEnabled("feature.notes", true);

  // Raw ?t= timestamp seek parameter
  const rawT = searchParams?.get("t");

  const [course, setCourse] = useState<CourseData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"overview" | "notes">("overview");
  const [autoplayNext, setAutoplayNext] = useState(true);
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [isTogglingBookmark, setIsTogglingBookmark] = useState(false);
  const [viewingAttachment, setViewingAttachment] = useState<AttachmentData | null>(null);

  // Default sidebar open only on desktop viewports (>= 1024px)
  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 1024) {
      setIsSidebarOpen(true);
    }
  }, []);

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

  // Server-authoritative entitlement check
  // Access is strictly granted ONLY when the server confirms active access AND it has not expired.
  // Stale enrollment flags or cached tokens never override server access decisions.
  const isServerAccessGranted = Boolean(
    (course as any)?.access !== undefined ? (course as any).access.hasAccess : (course?.isEntitled ?? false)
  );
  const isAccessExpired = Boolean(
    (course as any)?.isExpired ||
      (course as any)?.access?.isExpired ||
      (course?.accessExpiresAt && new Date(course.accessExpiresAt) <= new Date())
  );
  const isEntitled = Boolean(user && isServerAccessGranted && !isAccessExpired);

  // Determine specific access / paywall state
  const accessState = useMemo(() => {
    if (!user) {
      return {
        type: "UNAUTHENTICATED" as const,
        title: "Sign In Required",
        badge: "AUTHENTICATION REQUIRED",
        description: `Sign in to your Edclipse account to stream "${course?.title || "this course"}", access downloadable code attachments, and track curriculum completion.`,
        primaryAction: {
          label: "Sign In to Edclipse",
          href: `/login?redirect=/learn/${slug}/${lectureId}`,
        },
        secondaryAction: {
          label: "Create Account",
          href: "/register",
        },
      };
    }

    const isExpired =
      Boolean(course?.accessExpiresAt && new Date(course.accessExpiresAt) <= new Date()) ||
      (course as any)?.access?.reason?.toLowerCase().includes("expired");

    if (isExpired) {
      return {
        type: "EXPIRED" as const,
        title: "Enrollment Expired",
        badge: "ACCESS ELAPSED",
        description: `Your access to "${course?.title || "this course"}" has elapsed. Renew your enrollment or activate a membership pass to resume learning.`,
        primaryAction: {
          label: "Renew Course Enrollment",
          href: `/courses/${slug}`,
        },
        secondaryAction: {
          label: "Explore Membership Plans",
          href: "/subscribe",
        },
      };
    }

    if (course?.canEnrollFree || (course as any)?.isFree || (course as any)?.effectivePriceMinor === 0) {
      return {
        type: "FREE_AVAILABLE" as const,
        title: "Free Enrollment Required",
        badge: "FREE ENROLLMENT AVAILABLE",
        description: `"${course?.title || "This course"}" is open for free enrollment. Enroll now to unlock high-definition video playback, curriculum tracking, and resource files.`,
        primaryAction: {
          label: "Enroll in Course (Free)",
          href: `/courses/${slug}`,
        },
        secondaryAction: {
          label: "Course Overview",
          href: `/courses/${slug}`,
        },
      };
    }

    if (course?.canUseAllowance) {
      return {
        type: "CREDIT_AVAILABLE" as const,
        title: "Course Enrollment Required",
        badge: "1-CREDIT UNLOCK AVAILABLE",
        description: `You have membership course allowance available. Redeem 1 credit to unlock full 30-day access to "${course?.title || "this course"}".`,
        primaryAction: {
          label: "Unlock with 1 Credit",
          href: `/courses/${slug}`,
        },
        secondaryAction: {
          label: "Course Overview",
          href: `/courses/${slug}`,
        },
      };
    }

    if (course?.canPurchase) {
      const priceDisplay =
        course.formattedPrice ||
        (course.effectivePriceMinor
          ? formatMoney({
              amountMinor: course.effectivePriceMinor,
              currency: course.effectiveCurrency || "USD",
              showFree: true,
            })
          : null);
      return {
        type: "PURCHASE_REQUIRED" as const,
        title: "Course Enrollment Required",
        badge: "ENROLLMENT REQUIRED",
        description: `This lecture is part of "${course?.title || "this course"}". Valid enrollment or an active membership pass is required to stream this lecture and access curriculum files.`,
        primaryAction: {
          label: priceDisplay ? `Enroll — ${priceDisplay}` : "Enroll in Course",
          href: `/courses/${slug}`,
        },
        secondaryAction: {
          label: "View Membership Plans",
          href: "/subscribe",
        },
      };
    }

    return {
      type: "UNAUTHORIZED" as const,
      title: "Course Enrollment Required",
      badge: "ENROLLMENT REQUIRED",
      description: `This lecture is part of "${course?.title || "this course"}". Valid enrollment is required to stream this lecture.`,
      primaryAction: {
        label: "View Course Syllabus",
        href: `/courses/${slug}`,
      },
      secondaryAction: {
        label: "Membership Plans",
        href: "/subscribe",
      },
    };
  }, [user, course, slug, lectureId]);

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

  // Parse and strictly validate ?t= timestamp seek parameter with duration clamping
  const targetSeekTime = useMemo(() => {
    return parseSeekTimestamp(rawT, currentLecture?.duration);
  }, [rawT, currentLecture?.duration]);

  // Free preview support: allow playback if the lecture is explicitly marked as preview
  const isCurrentLecturePreview = Boolean(
    currentLecture &&
      ((currentLecture as any).isPreview ||
        (currentLecture as any).isFreePreview ||
        (currentLecture as any).preview)
  );

  const canPlayCurrentLecture = Boolean(
    isEntitled ||
      (isCurrentLecturePreview &&
        (currentLecture?.videoUrl ||
          currentLecture?.bunnyVideoId ||
          currentLecture?.embedUrl))
  );

  // Sync bookmark state
  useEffect(() => {
    if (currentLecture) {
      setIsBookmarked(Boolean(currentLecture.isBookmarked));
    }
  }, [currentLecture]);

  // Authoritative player engine availability: Bunny Stream is exclusive video provider
  const providerAvailability = useMemo(() => {
    if (!currentLecture) {
      return {
        hasBunny: false,
        effectiveEngine: "bunny-embed" as PlayerEngineType,
        options: [] as Array<{ id: PlayerEngineType; label: string; available: boolean }>,
        isPlayable: false,
      };
    }

    const hasBunny = Boolean(
      currentLecture.hasBunnySource ??
      (currentLecture.videoProvider === "bunny" ||
        currentLecture.bunnyVideoId ||
        (currentLecture.videoMetadata && currentLecture.videoMetadata.includes("bunny")) ||
        (currentLecture.videoUrl &&
          (currentLecture.videoUrl.includes("mediadelivery.net") ||
            currentLecture.videoUrl.includes("b-cdn.net"))))
    );

    const options: Array<{ id: PlayerEngineType; label: string; available: boolean }> = [
      { id: "bunny-embed", label: "Bunny Stream", available: hasBunny },
    ];

    return {
      hasBunny,
      effectiveEngine: "bunny-embed" as PlayerEngineType,
      options,
      isPlayable: hasBunny,
    };
  }, [currentLecture]);

  const availableEngines = providerAvailability.options;
  const [selectedEngine, setSelectedEngine] = useState<PlayerEngineType | null>(null);

  // Effective engine: availability ALWAYS wins over remembered preference
  const effectiveEngine = useMemo(() => {
    if (
      selectedEngine &&
      selectedEngine === "bunny-embed" &&
      providerAvailability.hasBunny
    ) {
      return selectedEngine;
    }
    return providerAvailability.effectiveEngine;
  }, [selectedEngine, providerAvailability]);

  const handleSelectEngine = (engine: PlayerEngineType) => {
    if (engine === "bunny-embed" && !providerAvailability.hasBunny) return;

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
    if (!course || !currentLecture || isTogglingBookmark || !isEntitled) return;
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
          <span className="text-xs text-stone-500 dark:text-zinc-400 font-mono">Loading player...</span>
        </div>
      </div>
    );
  }

  if (!course || !currentLecture) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
        <p className="text-sm text-rose-500 dark:text-rose-400">Lecture not found or removed.</p>
        <Link
          href={`/courses/${slug}`}
          className="text-xs text-violet-600 dark:text-violet-400 hover:underline flex items-center gap-1.5"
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
    if (isLectureDone || !course || !currentLecture || !isEntitled) return;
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
    <div className="flex-1 flex flex-col min-h-screen bg-stone-50 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 transition-colors">
      {/* 1. Player Top Bar */}
      <header className="sticky top-0 z-30 h-14 border-b border-stone-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between shrink-0 select-none">
        {/* Left: Back Link & Course Title */}
        <div className="flex items-center gap-4 min-w-0">
          <Link
            href={`/courses/${slug}`}
            className="flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100 transition-colors shrink-0"
            title="Back to syllabus"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Course Syllabus</span>
          </Link>

          <span className="text-stone-300 dark:text-zinc-700 hidden sm:inline">|</span>

          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-stone-800 dark:text-zinc-200 truncate">
              {course.title}
            </span>
          </div>
        </div>

        {/* Right: Autoplay toggle & Sidebar toggle */}
        <div className="flex items-center gap-3 shrink-0">
          {/* Autoplay Next Switch */}
          <label className="hidden sm:flex items-center gap-2 text-xs text-stone-600 dark:text-zinc-400 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoplayNext}
              onChange={(e) => setAutoplayNext(e.target.checked)}
              disabled={!isEntitled}
              className="w-3.5 h-3.5 rounded border-stone-300 dark:border-zinc-700 bg-stone-100 dark:bg-zinc-800 text-violet-600 accent-violet-600 cursor-pointer disabled:opacity-50"
            />
            <span>Autoplay next</span>
          </label>

          {/* Toggle Sidebar */}
          <button
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-stone-100 dark:bg-zinc-900 hover:bg-stone-200 dark:hover:bg-zinc-800 text-stone-800 dark:text-zinc-300 border border-stone-200 dark:border-zinc-800 transition-colors cursor-pointer"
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
      <div className="max-w-[1720px] w-full mx-auto flex-1 flex flex-col lg:flex-row min-h-0 relative">
        {/* Left Column: Video & Tabs area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Video Player Container (Permanent Cinema Stage) */}
          <div className="w-full p-0 sm:p-2 lg:p-4 2xl:p-6 flex justify-center bg-black/95 sm:bg-transparent">
            <div className="w-full max-w-[1440px] 2xl:max-w-[1600px] overflow-hidden rounded-none sm:rounded-2xl shadow-2xl bg-black">
              {!canPlayCurrentLecture ? (
                /* Sovereign Amethyst Access-Required Screen / Paywall Overlay */
                <div
                  data-testid="player-paywall-overlay"
                  className="relative w-full aspect-video flex flex-col items-center justify-center p-6 sm:p-10 text-center bg-gradient-to-br from-zinc-950 via-[#100d1c] to-black border border-stone-200/20 dark:border-[#272732] select-none overflow-hidden"
                >
                  <div className="absolute inset-0 bg-radial-at-c from-violet-950/30 via-transparent to-transparent pointer-events-none" />

                  <div className="relative z-10 max-w-lg w-full space-y-4">
                    <div className="w-14 h-14 rounded-2xl bg-violet-600/15 border border-violet-500/30 text-violet-400 flex items-center justify-center mx-auto shadow-inner">
                      <Lock className="w-6 h-6 stroke-[1.75]" />
                    </div>

                    <div className="inline-block">
                      <span className="px-3 py-1 text-[10px] font-mono font-bold uppercase rounded-md bg-violet-950/80 border border-violet-700/50 text-violet-300 tracking-wider">
                        {accessState.badge}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-xl sm:text-2xl font-bold text-stone-100 dark:text-white">
                        {accessState.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-stone-400 dark:text-zinc-400 leading-relaxed max-w-md mx-auto">
                        {accessState.description}
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                      <Link
                        href={accessState.primaryAction.href}
                        data-testid="paywall-primary-cta"
                        className="btn-specular w-full sm:w-auto px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shadow-lg shadow-violet-900/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <span>{accessState.primaryAction.label}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>

                      {accessState.secondaryAction && (
                        <Link
                          href={accessState.secondaryAction.href}
                          className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-stone-900/80 hover:bg-stone-800 text-stone-300 hover:text-white text-xs font-medium border border-stone-800 transition-colors flex items-center justify-center cursor-pointer"
                        >
                          {accessState.secondaryAction.label}
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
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
                  resources={currentLecture.resources || []}
                  userEmail={user?.email}
                  userName={user?.name}
                  userId={user?.userId}
                  watermarkEnabled={watermarkEnabled}
                  preferredEngine={effectiveEngine}
                  onEngineChange={handleSelectEngine}
                  initialSeekTime={targetSeekTime}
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
              )}
            </div>
          </div>

          {/* Lecture Controls & Metadata Header */}
          <div className="max-w-[1440px] 2xl:max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-stone-200 dark:border-zinc-800">
              <div className="space-y-1 min-w-0">
                <span className="text-xs font-mono font-medium text-violet-600 dark:text-violet-400">
                  {currentItem?.sectionTitle}
                </span>
                <h1 className="text-lg sm:text-xl font-bold text-stone-900 dark:text-zinc-100 break-words">
                  {currentLecture.title}
                </h1>
              </div>

              {/* Action Buttons: 2-row mobile structure / inline desktop row */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto shrink-0">
                {/* Row 1 (Mobile & Desktop) */}
                <div className="grid grid-cols-[auto_1fr_auto] sm:flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
                  {/* Primary Player Indicator */}
                  <div className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 min-h-[38px] sm:min-h-[36px] text-xs font-medium rounded-xl bg-stone-100 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700/80 text-stone-800 dark:text-zinc-300 shadow-xs whitespace-nowrap">
                    <Zap className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                    <span className="hidden xs:inline sm:inline">Bunny Stream</span>
                    <span className="xs:hidden sm:hidden">Bunny</span>
                  </div>

                  {/* ONE-WAY Mark as Done Button */}
                  <button
                    type="button"
                    onClick={handleMarkLectureDone}
                    disabled={isLectureDone || !isEntitled}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] sm:min-h-[36px] text-xs font-semibold rounded-xl border transition-all shrink-0 whitespace-nowrap ${
                      !isEntitled
                        ? "bg-stone-100 dark:bg-zinc-900/50 border-stone-200 dark:border-zinc-800 text-stone-400 dark:text-zinc-600 cursor-not-allowed opacity-60"
                        : isLectureDone
                        ? "bg-emerald-50 dark:bg-emerald-500/20 border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300 cursor-default"
                        : "bg-stone-100 dark:bg-zinc-900 hover:bg-stone-200 dark:hover:bg-zinc-800 border-stone-200 dark:border-zinc-700 text-stone-800 dark:text-zinc-200 active:scale-95 cursor-pointer shadow-xs"
                    }`}
                    title={
                      !isEntitled
                        ? "Enrollment required to track completion"
                        : isLectureDone
                        ? "Lecture is marked as completed (Permanent)"
                        : "Mark this lecture as completed"
                    }
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="whitespace-nowrap">{isLectureDone ? "Done" : "Mark Done"}</span>
                  </button>

                  {/* Bookmark Button */}
                  {isBookmarksEnabled && (
                    <button
                      onClick={handleToggleBookmark}
                      disabled={isTogglingBookmark || !isEntitled}
                      className={`flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] sm:min-h-[36px] text-xs font-medium rounded-xl border transition-colors shrink-0 whitespace-nowrap ${
                        !isEntitled
                          ? "bg-stone-100 dark:bg-zinc-900/50 border-stone-200 dark:border-zinc-800 text-stone-400 dark:text-zinc-600 cursor-not-allowed opacity-60"
                          : isBookmarked
                          ? "bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-600/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/60 cursor-pointer"
                          : "bg-stone-100 dark:bg-zinc-900 border-stone-200 dark:border-zinc-800 text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200 cursor-pointer"
                      }`}
                      title={
                        !isEntitled
                          ? "Enrollment required to bookmark"
                          : isBookmarked
                          ? "Remove bookmark"
                          : "Bookmark this lecture"
                      }
                      aria-label={isBookmarked ? "Remove bookmark" : "Bookmark lecture"}
                    >
                      <Bookmark
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isBookmarked ? "fill-amber-500 text-amber-500" : ""
                        }`}
                      />
                      <span className="whitespace-nowrap">{isBookmarked ? "Saved" : "Save"}</span>
                    </button>
                  )}
                </div>

                {/* Row 2 (Mobile) / Desktop Continuation: Previous & Next */}
                <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                  {/* Previous Button */}
                  <button
                    onClick={handlePrevLecture}
                    disabled={!prevLecture}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[38px] sm:min-h-[36px] text-xs font-medium text-stone-700 dark:text-zinc-300 hover:text-stone-900 dark:hover:text-white bg-stone-100 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl transition-colors disabled:opacity-30 disabled:pointer-events-none whitespace-nowrap cursor-pointer"
                    title={prevLecture ? `Previous: ${prevLecture.title}` : "First lecture"}
                  >
                    <ChevronLeft className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">Previous</span>
                  </button>

                  {/* Next Button */}
                  <button
                    onClick={handleNextLecture}
                    disabled={!nextLecture}
                    className="btn-specular flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2 min-h-[38px] sm:min-h-[36px] text-xs font-semibold text-white bg-violet-600 hover:bg-violet-700 rounded-xl shadow-md transition-colors disabled:opacity-30 disabled:pointer-events-none whitespace-nowrap cursor-pointer"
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
              <div className="flex items-center gap-2 border-b border-stone-200 dark:border-zinc-800 pb-2 overflow-x-auto no-scrollbar scroll-smooth">
                <button
                  onClick={() => setActiveTab("overview")}
                  className={`flex items-center gap-2 px-3 py-2 sm:py-1.5 text-xs font-medium rounded-xl shrink-0 transition-colors cursor-pointer ${
                    activeTab === "overview"
                      ? "bg-stone-200 dark:bg-zinc-800 text-stone-900 dark:text-zinc-100 font-semibold"
                      : "text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200"
                  }`}
                >
                  <Info className="w-3.5 h-3.5" />
                  <span>Overview &amp; Materials</span>
                </button>

                {isNotesEnabled && (
                  <button
                    onClick={() => setActiveTab("notes")}
                    className={`flex items-center gap-2 px-3 py-2 sm:py-1.5 text-xs font-medium rounded-xl shrink-0 transition-colors cursor-pointer ${
                      activeTab === "notes"
                        ? "bg-stone-200 dark:bg-zinc-800 text-stone-900 dark:text-zinc-100 font-semibold"
                        : "text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200"
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>My Notes</span>
                  </button>
                )}
              </div>

              {/* Tab 1: Overview & Materials */}
              {activeTab === "overview" && (
                <div className="space-y-6 animate-fade-in">
                  {currentLecture.description ? (
                    <div className="bg-white dark:bg-zinc-900/30 border border-stone-200 dark:border-zinc-800/80 rounded-2xl p-5 shadow-xs">
                      <h3 className="text-xs font-mono font-medium text-stone-500 dark:text-zinc-400 uppercase tracking-wider mb-2">
                        Lecture Overview
                      </h3>
                      <p className="text-sm text-stone-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                        {currentLecture.description}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-stone-500 dark:text-zinc-500 italic">
                      No additional description provided for this lecture.
                    </p>
                  )}

                  {/* Lecture Study Material Attachments & Resources */}
                  {!isEntitled ? (
                    <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900/40 border border-stone-200 dark:border-zinc-800 text-center space-y-2">
                      <Lock className="w-8 h-8 text-stone-400 dark:text-zinc-600 mx-auto" />
                      <p className="text-xs font-semibold text-stone-800 dark:text-zinc-200">
                        Curriculum Materials Locked
                      </p>
                      <p className="text-xs text-stone-500 dark:text-zinc-400 max-w-sm mx-auto">
                        Course enrollment is required to download lecture attachments and code repositories.
                      </p>
                    </div>
                  ) : (
                    (() => {
                      const allMaterials: {
                        id: string;
                        title: string;
                        fileType: string;
                        fileSize?: string;
                        downloadUrl: string;
                        canView: boolean;
                        rawAttachment?: AttachmentData;
                      }[] = [];

                      (currentLecture.attachments || []).forEach((att) => {
                        allMaterials.push({
                          id: att.id,
                          title: att.title,
                          fileType: att.fileType,
                          fileSize: att.fileSize || undefined,
                          downloadUrl: `/api/attachments/${att.id}?download=true`,
                          canView: true,
                          rawAttachment: att,
                        });
                      });

                      (currentLecture.resources || []).forEach((res) => {
                        const ext = res.fileName?.split(".").pop()?.toLowerCase() || res.type.toLowerCase();
                        const isPdf = ext === "pdf";
                        const isText = ["txt", "log", "text", "markdown", "md", "json", "vtt", "srt", "code"].includes(ext);
                        const sizeStr = res.fileSize > 0
                          ? res.fileSize >= 1024 * 1024
                            ? `${(res.fileSize / (1024 * 1024)).toFixed(1)} MB`
                            : `${Math.round(res.fileSize / 1024)} KB`
                          : undefined;

                        allMaterials.push({
                          id: res.id,
                          title: res.title,
                          fileType: ext,
                          fileSize: sizeStr,
                          downloadUrl: res.fileUrl,
                          canView: isPdf || isText,
                          rawAttachment: (isPdf || isText) ? {
                            id: res.id,
                            lectureId: currentLecture.id,
                            title: res.title,
                            fileUrl: res.fileUrl,
                            fileType: isPdf ? "pdf" : "txt",
                            fileSize: sizeStr,
                          } : undefined,
                        });
                      });

                      if (allMaterials.length === 0) return null;

                      return (
                        <div className="space-y-3 pt-2">
                          <div className="flex items-center gap-2 text-xs font-mono font-medium text-stone-500 dark:text-zinc-400 uppercase tracking-wider">
                            <Paperclip className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                            <span>Study Materials &amp; Resources ({allMaterials.length})</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {allMaterials.map((item) => {
                              const isPdf = item.fileType.toLowerCase() === "pdf";
                              const isText = ["txt", "log", "text", "markdown", "md", "json", "vtt", "srt", "code"].includes(item.fileType.toLowerCase());

                              return (
                                <div
                                  key={item.id}
                                  className="flex items-center justify-between p-3.5 rounded-2xl bg-white dark:bg-zinc-900/60 border border-stone-200 dark:border-zinc-800 hover:border-violet-300 dark:hover:border-violet-500/50 transition-all group shadow-xs"
                                >
                                  <div
                                    onClick={() => item.canView && item.rawAttachment && setViewingAttachment(item.rawAttachment)}
                                    className={`flex items-center gap-3 min-w-0 flex-1 ${item.canView ? "cursor-pointer" : ""}`}
                                  >
                                    <div className="w-8 h-8 rounded-xl bg-stone-100 dark:bg-zinc-800/80 border border-stone-200 dark:border-zinc-700/50 flex items-center justify-center shrink-0 group-hover:bg-violet-50 dark:group-hover:bg-violet-950/60 group-hover:border-violet-300 dark:group-hover:border-violet-500/50 group-hover:text-violet-600 dark:group-hover:text-violet-300 text-stone-500 dark:text-zinc-400 transition-colors">
                                      {isPdf ? (
                                        <FileText className="w-4 h-4 text-rose-500" />
                                      ) : isText ? (
                                        <FileText className="w-4 h-4 text-amber-500" />
                                      ) : (
                                        <Paperclip className="w-4 h-4 text-violet-500" />
                                      )}
                                    </div>
                                    <div className="min-w-0 pr-2">
                                      <p className="text-xs font-semibold text-stone-800 dark:text-zinc-200 group-hover:text-violet-600 dark:group-hover:text-white truncate">
                                        {item.title}
                                      </p>
                                      <div className="flex items-center gap-2 text-[10px] text-stone-500 dark:text-zinc-500 font-mono mt-0.5">
                                        <span className="uppercase font-semibold text-stone-600 dark:text-zinc-400">
                                          {item.fileType}
                                        </span>
                                        {item.fileSize && (
                                          <>
                                            <span>•</span>
                                            <span>{item.fileSize}</span>
                                          </>
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    {item.canView && item.rawAttachment && (
                                      <button
                                        type="button"
                                        onClick={() => setViewingAttachment(item.rawAttachment!)}
                                        className="px-2.5 py-1.5 rounded-lg bg-stone-100 dark:bg-zinc-800 hover:bg-violet-600 hover:text-white text-stone-700 dark:text-zinc-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                                        title="View Resource In-App"
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                        <span className="hidden sm:inline">View</span>
                                      </button>
                                    )}
                                    <a
                                      href={item.downloadUrl}
                                      className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:text-zinc-400 dark:hover:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors"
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
                      );
                    })()
                  )}
                </div>
              )}

              {/* Tab 2: Notes */}
              {isNotesEnabled && activeTab === "notes" && (
                <div className="animate-fade-in">
                  {!isEntitled ? (
                    <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900/40 border border-stone-200 dark:border-zinc-800 text-center space-y-2">
                      <Lock className="w-8 h-8 text-stone-400 dark:text-zinc-600 mx-auto" />
                      <p className="text-xs font-semibold text-stone-800 dark:text-zinc-200">
                        Study Notes Locked
                      </p>
                      <p className="text-xs text-stone-500 dark:text-zinc-400 max-w-sm mx-auto">
                        Sign in and enroll in this course to capture and save timestamped notes.
                      </p>
                    </div>
                  ) : (
                    <LectureNotes
                      courseId={course.id}
                      lectureId={currentLecture.id}
                    />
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
