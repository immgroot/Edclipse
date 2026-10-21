"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Bookmark, Clock, ArrowRight, BookOpen, Layers } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { formatTime } from "@/lib/utils";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { FeatureUnavailable } from "@/components/ui/FeatureUnavailable";

interface BookmarkItem {
  id: string;
  lectureId: string;
  courseId: string;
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
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [featureBlocked, setFeatureBlocked] = useState(false);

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
            {bookmarks.map((b) => (
              <Link
                key={b.id}
                href={`/learn/${b.course.slug}/${b.lecture.id}`}
                className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] hover:border-violet-300 dark:hover:border-zinc-700 hover:shadow-lg transition-all flex items-center justify-between group shadow-xs"
              >
                <div className="min-w-0 pr-4 space-y-1.5">
                  <span className="text-[10px] font-mono font-medium text-violet-600 dark:text-violet-400 block uppercase truncate">
                    {b.course.title}
                  </span>
                  <h4 className="text-sm font-semibold text-stone-900 dark:text-zinc-200 group-hover:text-violet-600 dark:group-hover:text-violet-300 transition-colors truncate">
                    {b.lecture.title}
                  </h4>
                  <div className="flex items-center gap-2 text-[11px] text-stone-500 dark:text-zinc-400 font-mono">
                    <span className="truncate">{b.lecture.section.title}</span>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3 text-stone-400 dark:text-zinc-500" />
                      {formatTime(b.lecture.duration)}
                    </span>
                  </div>
                </div>

                <div className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-zinc-800 group-hover:bg-violet-600 text-stone-500 dark:text-zinc-400 group-hover:text-white flex items-center justify-center shrink-0 transition-colors shadow-xs">
                  <ArrowRight className="w-4 h-4" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
