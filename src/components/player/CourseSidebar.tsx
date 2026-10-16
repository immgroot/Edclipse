"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  PlayCircle,
  Circle,
  X,
  Clock,
  BookOpen,
  Paperclip,
} from "lucide-react";
import { SectionItemData, LectureItemData } from "@/lib/types";
import { formatDuration, formatTime } from "@/lib/utils";

interface CourseSidebarProps {
  courseSlug: string;
  courseTitle: string;
  sections: SectionItemData[];
  currentLectureId: string;
  isOpen: boolean;
  onCloseMobile: () => void;
}

export function CourseSidebar({
  courseSlug,
  courseTitle,
  sections,
  currentLectureId,
  isOpen,
  onCloseMobile,
}: CourseSidebarProps) {
  // Track open sections (default: open the section containing current lecture)
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    sections.forEach((sec) => {
      const hasCurrent = sec.lectures.some((l) => l.id === currentLectureId);
      initial[sec.id] = hasCurrent || true; // Expand by default
    });
    return initial;
  });

  const toggleSection = (sectionId: string) => {
    setOpenSections((prev) => ({
      ...prev,
      [sectionId]: !prev[sectionId],
    }));
  };

  // Calculate overall course progress
  let totalLectures = 0;
  let completedLectures = 0;
  sections.forEach((sec) => {
    sec.lectures.forEach((lec) => {
      totalLectures++;
      if (lec.progress?.completed) {
        completedLectures++;
      }
    });
  });

  const progressPercent =
    totalLectures > 0 ? Math.round((completedLectures / totalLectures) * 100) : 0;

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-40 lg:hidden"
        />
      )}

      {/* Sidebar Panel */}
      <aside
        className={`bg-zinc-950 border-l border-zinc-800 flex flex-col shrink-0 transition-all duration-300 z-50 ${
          isOpen
            ? "fixed inset-y-0 right-0 w-80 sm:w-96 lg:sticky lg:top-14 lg:z-20 lg:h-[calc(100vh-3.5rem)] lg:max-h-[calc(100vh-3.5rem)] lg:w-80 xl:w-96 shadow-2xl lg:shadow-none translate-x-0"
            : "fixed inset-y-0 right-0 w-80 sm:w-96 translate-x-full lg:hidden"
        }`}
      >
        {/* Header */}
        <div className="p-4 border-b border-zinc-800/80 bg-zinc-900/50 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm text-zinc-100 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-violet-400" />
              <span>Course Content</span>
            </h3>
            <button
              onClick={onCloseMobile}
              className="lg:hidden text-zinc-400 hover:text-zinc-100 p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Progress bar */}
          <div className="flex flex-col gap-1.5 pt-1">
            <div className="flex justify-between items-center text-xs text-zinc-400 font-medium">
              <span>{progressPercent}% Complete</span>
              <span>
                {completedLectures}/{totalLectures} Lectures
              </span>
            </div>
            <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-violet-500 rounded-full transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* Sections and Lectures List */}
        <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/80">
          {sections.map((section, sIndex) => {
            const isExpanded = openSections[section.id] !== false;
            let secCompleted = 0;
            let secDuration = 0;
            section.lectures.forEach((l) => {
              if (l.progress?.completed) secCompleted++;
              secDuration += l.duration || 0;
            });

            return (
              <div key={section.id} className="bg-zinc-950">
                {/* Distinct Section Header Banner */}
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  className="w-full px-4 py-3.5 bg-zinc-900/90 hover:bg-zinc-850/90 border-b border-zinc-800/60 flex items-start justify-between text-left transition-colors group"
                >
                  <div className="flex-1 pr-2 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[10px] font-mono font-bold tracking-wider uppercase text-amber-400/90 bg-amber-950/50 border border-amber-800/30 px-1.5 py-0.5 rounded">
                        SEC {sIndex + 1}
                      </span>
                      <span className="text-[11px] font-mono text-zinc-400">
                        {secCompleted}/{section.lectures.length} done
                      </span>
                    </div>

                    <h4 className="text-xs sm:text-sm font-bold text-zinc-100 group-hover:text-amber-300 transition-colors line-clamp-2">
                      {section.title}
                    </h4>

                    <div className="text-[11px] text-zinc-500 font-mono mt-0.5">
                      {formatDuration(secDuration)}
                    </div>
                  </div>

                  <div className="text-zinc-400 group-hover:text-zinc-200 mt-0.5 shrink-0">
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                  </div>
                </button>

                {/* Section Lectures (Indented child list) */}
                {isExpanded && (
                  <div className="bg-zinc-950/90 divide-y divide-zinc-900/80 border-b border-zinc-850">
                    {section.lectures.map((lecture, lIdx) => {
                      const isCurrent = lecture.id === currentLectureId;
                      const isDone = lecture.progress?.completed;
                      const attCount = (lecture.attachments?.length || 0) + ((lecture as any).resources?.length || 0);

                      return (
                        <Link
                          key={lecture.id}
                          href={`/learn/${courseSlug}/${lecture.id}`}
                          onClick={onCloseMobile}
                          className={`flex items-start gap-2.5 pl-6 pr-4 py-3 transition-colors ${
                            isCurrent
                              ? "bg-violet-950/50 text-violet-200 border-l-2 border-violet-500"
                              : "text-zinc-300 hover:bg-zinc-900/60 hover:text-white"
                          }`}
                        >
                          <span className="text-[10px] font-mono text-zinc-500 mt-0.5 w-4 shrink-0">
                            {lIdx + 1}.
                          </span>

                          {/* Completion / Play status icon */}
                          <div className="mt-0.5 shrink-0">
                            {isDone ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                            ) : isCurrent ? (
                              <PlayCircle className="w-4 h-4 text-violet-400 animate-pulse" />
                            ) : (
                              <Circle className="w-4 h-4 text-zinc-600" />
                            )}
                          </div>

                          {/* Lecture Title & Duration */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p
                                className={`text-xs sm:text-sm leading-snug line-clamp-2 truncate ${
                                  isCurrent
                                    ? "font-semibold text-violet-100"
                                    : isDone
                                    ? "text-zinc-400"
                                    : "text-zinc-200"
                                }`}
                              >
                                {lecture.title}
                              </p>

                              {attCount > 0 && (
                                <span
                                  className="text-[9px] font-mono px-1 py-0.2 rounded bg-zinc-800 text-zinc-400 shrink-0 flex items-center gap-0.5"
                                  title={`${attCount} attachments`}
                                >
                                  <Paperclip className="w-2.5 h-2.5" />
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 font-mono mt-1">
                              <Clock className="w-3 h-3 text-zinc-600" />
                              <span>{formatTime(lecture.duration)}</span>
                            </div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </aside>
    </>
  );
}
