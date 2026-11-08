"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Bookmark, Clock, ArrowRight, BookOpen, Layers, Trash2, Play } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { formatTime } from "@/lib/utils";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { useToast } from "@/components/ui/Toast";
import { FeatureUnavailable } from "@/components/ui/FeatureUnavailable";

interface BookmarkItem {
  id: string;
  lectureId: string;
  courseId: string;
  currentPosition?: number;
  progress?: {
    currentPosition: number;
    duration: number;
    completed: boolean;
  } | null;
  lecture: {
    id: string;
    title: string;
    duration: number;
    section: {
      title: string;
    };
  };
  course: {
    id: string;
    title: string;
    slug: string;
    thumbnailUrl?: string | null;
  };
}

export default function BookmarksPage() {
  const { isFeatureEnabled } = useSiteSettings();
  const { success, error } = useToast();
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [featureBlocked, setFeatureBlocked] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/bookmarks");
        if (res.status === 403 || res.status === 503) {
          setFeatureBlocked(true);
          return;
        }
        if (res.ok) {
          const data = await res.json();
          setBookmarks(data.bookmarks || []);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoading(false);
      }
    }
    load();
  }, []);

  const handleDeleteBookmark = async (
    courseId: string,
    lectureId: string,
    bookmarkId: string,
    e: React.MouseEvent
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (deletingId) return;

    setDeletingId(bookmarkId);
    try {
      const res = await fetch("/api/bookmarks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId, lectureId }),
      });

      if (res.ok) {
        setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
        success("Bookmark removed");
      } else {
        error("Failed to remove bookmark");
      }
    } catch {
      error("Network error removing bookmark");
    } finally {
      setDeletingId(null);
    }
  };

  const isEnabled = isFeatureEnabled("feature.bookmarks", true) && !featureBlocked;

  if (!isEnabled && !isLoading) {
    return (
      <div className="min-h-screen flex flex-col bg-stone-50 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 transition-colors">
        <Navbar />
        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <FeatureUnavailable
            featureName="Lecture Bookmarks"
            description="The bookmarks feature is currently disabled or temporarily paused by system administrator. Your saved bookmarks remain safely preserved."
          />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-stone-50 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 transition-colors">
      <Navbar />
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-600 dark:text-violet-400">
            <span>Student Portal</span>
            <span className="text-stone-300 dark:text-zinc-600">/</span>
            <span className="text-stone-500 dark:text-zinc-400">Revision Tools</span>
          </div>
          <h1 className="text-2xl font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2 mt-1">
            <Bookmark className="w-5 h-5 text-amber-500 fill-amber-500" />
            <span>My Bookmarks</span>
          </h1>
          <p className="text-xs text-stone-600 dark:text-zinc-400 mt-1">
            Quickly jump back to key lectures and timestamps you saved for fast revision.
          </p>
        </div>

        {isLoading ? (
          <div className="text-center py-20 text-xs text-stone-500 dark:text-zinc-400 font-mono">
            Loading bookmarks...
          </div>
        ) : bookmarks.length === 0 ? (
          <div className="text-center py-16 bg-white dark:bg-zinc-900/30 border border-dashed border-stone-200 dark:border-zinc-800 rounded-2xl p-8 shadow-xs">
            <Bookmark className="w-10 h-10 text-stone-400 dark:text-zinc-600 mx-auto mb-3" />
            <h4 className="text-base font-semibold text-stone-900 dark:text-zinc-300">
              No bookmarked lectures yet.
            </h4>
            <p className="text-xs text-stone-500 dark:text-zinc-500 mt-1 max-w-sm mx-auto leading-relaxed">
              Click the bookmark icon in any lecture video player to save key topics here for quick revision.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {bookmarks.map((b) => {
              const pos = b.currentPosition ?? b.progress?.currentPosition ?? 0;
              const hasSavedPosition = pos > 0;
              const seekUrl = hasSavedPosition
                ? `/learn/${b.course.slug}/${b.lecture.id}?t=${Math.floor(pos)}`
                : `/learn/${b.course.slug}/${b.lecture.id}`;

              return (
                <div
                  key={b.id}
                  data-testid="bookmark-card"
                  className="p-5 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] hover:border-violet-300 dark:hover:border-zinc-700 hover:shadow-lg transition-all flex flex-col justify-between group shadow-xs gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono font-medium text-violet-600 dark:text-violet-400 block uppercase truncate">
                        {b.course.title}
                      </span>
                      {hasSavedPosition ? (
                        <span
                          data-testid="bookmark-timestamp-badge"
                          className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-lg bg-violet-100 dark:bg-violet-950/60 text-violet-800 dark:text-violet-300 border border-violet-200 dark:border-violet-800/40 font-semibold shrink-0"
                          title={`Saved at ${formatTime(pos)}`}
                        >
                          <Clock className="w-3 h-3 text-violet-600 dark:text-violet-400" />
                          <span>{formatTime(pos)}</span>
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-lg bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-400 border border-stone-200 dark:border-zinc-700/50 shrink-0"
                          title={`Duration: ${formatTime(b.lecture.duration)}`}
                        >
                          <Clock className="w-3 h-3 text-stone-400 dark:text-zinc-500" />
                          <span>{formatTime(b.lecture.duration)}</span>
                        </span>
                      )}
                    </div>

                    <h4 className="text-sm font-semibold text-stone-900 dark:text-zinc-200 group-hover:text-violet-600 dark:group-hover:text-violet-300 transition-colors line-clamp-2">
                      {b.lecture.title}
                    </h4>

                    <div className="flex items-center gap-2 text-[11px] text-stone-500 dark:text-zinc-400 font-mono">
                      <span className="truncate">{b.lecture.section.title}</span>
                      <span>•</span>
                      <span>Total {formatTime(b.lecture.duration)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-stone-100 dark:border-zinc-800/80 gap-2">
                    <button
                      type="button"
                      onClick={(e) => handleDeleteBookmark(b.courseId, b.lectureId, b.id, e)}
                      disabled={deletingId === b.id}
                      className="p-1.5 text-stone-400 hover:text-rose-600 dark:text-zinc-500 dark:hover:text-rose-400 rounded-lg hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50"
                      title="Remove bookmark"
                      aria-label="Remove bookmark"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>

                    <Link
                      href={seekUrl}
                      data-testid="bookmark-seek-link"
                      className="btn-specular inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shadow-xs transition-colors"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>{hasSavedPosition ? `Resume [${formatTime(pos)}]` : "Start Lecture"}</span>
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
