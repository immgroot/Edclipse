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
        className={`fixed lg:static top-0 right-0 bottom-0 z-50 lg:z-10 w-80 sm:w-96 lg:w-80 xl:w-96 bg-zinc-950 border-l border-zinc-800 flex flex-col transition-transform duration-300 ease-in-out shrink-0 h-full ${
          isOpen ? "translate-x-0" : "translate-x-full lg:translate-x-0"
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
        <div className="flex-1 overflow-y-auto divide-y divide-zinc-850">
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
                {/* Section Header Accordion */}
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  className="w-full px-4 py-3 flex items-start justify-between text-left hover:bg-zinc-900/60 transition-colors group"
                >
                  <div className="flex-1 pr-2">
                    <span className="text-[11px] font-mono font-medium text-zinc-400 tracking-wider uppercase block mb-0.5">
                      Section {sIndex + 1}
                    </span>
                    <h4 className="text-xs sm:text-sm font-medium text-zinc-200 group-hover:text-white transition-colors line-clamp-2">
                      {section.title}
                    </h4>
                    <div className="flex items-center gap-2 text-[11px] text-zinc-400 mt-1">
                      <span>
                        {secCompleted}/{section.lectures.length} completed
                      </span>
                      <span>•</span>
                      <span>{formatDuration(secDuration)}</span>
                    </div>
                  </div>
                  <div className="text-zinc-400 group-hover:text-zinc-200 mt-1">
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                  </div>
                </button>

                {/* Section Lectures */}
                {isExpanded && (
                  <div className="bg-zinc-900/30 border-t border-zinc-850/60 divide-y divide-zinc-850/40">
                    {section.lectures.map((lecture) => {
                      const isCurrent = lecture.id === currentLectureId;
                      const isDone = lecture.progress?.completed;

                      return (
                        <Link
                          key={lecture.id}
                          href={`/learn/${courseSlug}/${lecture.id}`}
                          onClick={onCloseMobile}
                          className={`flex items-start gap-3 px-4 py-3 transition-colors ${
                            isCurrent
                              ? "bg-violet-950/40 text-violet-200 border-l-2 border-violet-500"
                              : "text-zinc-300 hover:bg-zinc-900/80 hover:text-white"
                          }`}
                        >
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
                            <p
                              className={`text-xs sm:text-sm leading-snug line-clamp-2 ${
                                isCurrent
                                  ? "font-medium text-violet-100"
                                  : isDone
                                  ? "text-zinc-400"
                                  : "text-zinc-300"
                              }`}
                            >
                              {lecture.title}
                            </p>
                            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 mt-1">
                              <Clock className="w-3 h-3" />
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
