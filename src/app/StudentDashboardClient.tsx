"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Play,
  Clock,
  Layers,
  Search,
  BookOpen,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  Lock,
  User,
  Shield,
} from "lucide-react";
import { SessionUser } from "@/lib/types";
import { formatDuration, formatTime } from "@/lib/utils";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { CourseCardSkeleton, DashboardHeroSkeleton } from "@/components/ui/Skeleton";

interface CourseItem {
  id: string;
  title: string;
  slug: string;
  description?: string;
  thumbnailUrl?: string;
  category?: string;
  tags?: string;
  priceMinor?: number;
  currency?: string;
  accessDurationDays?: number;
  isEnrolled?: boolean;
  entitlement?: {
    enrollmentType: string;
    expiresAt: string | null;
    isUnlimited: boolean;
    status: string;
    consumesFreeSlot: boolean;
  } | null;
  sectionsCount: number;
  totalLectures: number;
  totalDuration: number;
  completedLectures: number;
  progressPercentage: number;
  lastWatchedLecture?: {
    id: string;
    title: string;
    sectionTitle: string;
    currentPosition: number;
    duration: number;
  } | null;
}

export function StudentDashboardClient({ user }: { user: SessionUser | null }) {
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [heroCourse, setHeroCourse] = useState<CourseItem | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [membershipData, setMembershipData] = useState<any>(null);

  useEffect(() => {
    async function loadData() {
      try {
        const [coursesRes, meRes] = await Promise.all([
          fetch("/api/courses", { cache: "no-store" }),
          fetch("/api/auth/me", { cache: "no-store" }),
        ]);

        if (coursesRes.ok) {
          const data = await coursesRes.json();
          setCourses(data.courses || []);
          setHeroCourse(data.heroContinueCourse || null);
        }

        if (meRes.ok) {
          const meData = await meRes.json();
          setMembershipData(meData.user || null);
        }
      } catch (err) {
        console.error("Dashboard data load error:", err);
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, []);

  const filteredCourses = courses.filter((c) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      c.title.toLowerCase().includes(q) ||
      (c.description && c.description.toLowerCase().includes(q)) ||
      (c.category && c.category.toLowerCase().includes(q))
    );
  });

  if (isLoading) {
    return (
      <div className="space-y-10">
        <DashboardHeroSkeleton />
        <div className="space-y-4">
          <div className="h-6 w-32 bg-zinc-800 rounded animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <CourseCardSkeleton />
            <CourseCardSkeleton />
            <CourseCardSkeleton />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      {/* 1. Membership & Allowance Summary Banner */}
      {membershipData && (
        <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-violet-950/40 via-zinc-900/60 to-zinc-900/80 border border-violet-800/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-xl animate-fade-in">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className={`w-2 h-2 rounded-full ${membershipData.membership?.isActive ? "bg-emerald-400 animate-pulse" : "bg-zinc-500"}`} />
            <span className="font-semibold text-zinc-100">
              {membershipData.membership?.isUnlimited
                ? "Unlimited Membership Access"
                : membershipData.membership?.isActive
                ? `Membership Active • ${membershipData.membership?.daysRemaining || 0} days remaining`
                : membershipData.trial?.isActive
                ? "24-Hour Trial Active"
                : !membershipData.trial?.used
                ? "Free Tier • 1-Time 24-Hour Trial Available"
                : "Free Tier • Pay-As-You-Go"}
            </span>
            {membershipData.membership?.isActive && (
              <>
                <span className="text-zinc-600 hidden sm:inline">•</span>
                <span className="text-zinc-400">
                  Included Courses:{" "}
                  <strong className="text-zinc-200 font-mono">
                    {membershipData.freeCourseAllowance?.isUnlimited
                      ? "Unlimited"
                      : `${membershipData.freeCourseAllowance?.used || 0} / ${membershipData.freeCourseAllowance?.total || 0} used`}
                  </strong>
                </span>
              </>
            )}
          </div>

          <Link
            href="/account"
            className="text-violet-400 hover:text-violet-300 font-medium inline-flex items-center gap-1 shrink-0 transition-colors"
          >
            <span>Account Details &amp; Quota &rarr;</span>
          </Link>
        </div>
      )}

      {/* 2. Continue Learning Hero Section */}
      {heroCourse && heroCourse.isEnrolled && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono font-medium text-violet-400 uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Continue Learning</span>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-zinc-800 bg-gradient-to-br from-zinc-900/90 via-zinc-900/50 to-zinc-950 p-6 sm:p-8 backdrop-blur-sm shadow-2xl">
            {/* Ambient accent background glow */}
            <div className="absolute top-0 right-0 w-96 h-96 bg-violet-600/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />

            <div className="relative z-10 flex flex-col md:flex-row gap-6 md:gap-8 items-start md:items-center justify-between">
              {/* Left / Center content */}
              <div className="flex-1 space-y-4 max-w-2xl">
                {heroCourse.category && (
                  <span className="inline-block px-2.5 py-0.5 text-[11px] font-medium text-violet-300 bg-violet-950/60 border border-violet-800/40 rounded-full">
                    {heroCourse.category}
                  </span>
                )}

                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-zinc-100 mb-2">
                    {heroCourse.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                    <span>{heroCourse.sectionsCount} Sections</span>
                    <span>•</span>
                    <span>{heroCourse.totalLectures} Lectures</span>
                    <span>•</span>
                    <span className="flex items-center gap-1 font-mono">
                      <Clock className="w-3 h-3 text-zinc-500" />
                      {formatDuration(heroCourse.totalDuration)}
                    </span>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex justify-between items-center text-xs text-zinc-400">
                    <span>
                      Progress ({heroCourse.completedLectures} of {heroCourse.totalLectures} lectures completed)
                    </span>
                    <span className="font-semibold text-zinc-200">
                      {heroCourse.progressPercentage}%
                    </span>
                  </div>
                  <ProgressBar progress={heroCourse.progressPercentage} size="md" />
                </div>

                {/* Continue prompt info */}
                {heroCourse.lastWatchedLecture && (
                  <div className="bg-zinc-950/50 border border-zinc-800/80 rounded-xl p-3 text-xs text-zinc-300 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <span className="text-zinc-500 block text-[10px] uppercase font-mono tracking-wider">
                        Next up:
                      </span>
                      <p className="font-medium text-zinc-200 truncate mt-0.5">
                        &quot;{heroCourse.lastWatchedLecture.title}&quot;
                      </p>
                    </div>
                    {heroCourse.lastWatchedLecture.currentPosition > 0 && (
                      <span className="font-mono text-xs text-violet-400 shrink-0 bg-violet-950/40 px-2 py-1 rounded">
                        Resume from {formatTime(heroCourse.lastWatchedLecture.currentPosition)}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Action Button */}
              <div className="shrink-0 w-full sm:w-auto">
                <Link
                  href={
                    heroCourse.lastWatchedLecture
                      ? `/learn/${heroCourse.slug}/${heroCourse.lastWatchedLecture.id}`
                      : `/courses/${heroCourse.slug}`
                  }
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3.5 bg-violet-600 hover:bg-violet-500 text-white font-medium text-sm rounded-xl shadow-lg shadow-violet-600/25 transition-transform active:scale-95"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Continue Learning</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 3. My Courses Section */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-zinc-100">Course Catalog</h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Select an enrolled course to study or enroll with your free allowance.
            </p>
          </div>

          {/* Search Filter */}
          {courses.length > 1 && (
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                placeholder="Search courses..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg pl-9 pr-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-violet-500 transition-colors"
              />
            </div>
          )}
        </div>

        {filteredCourses.length === 0 ? (
          <div className="text-center py-16 bg-zinc-900/30 border border-dashed border-zinc-800 rounded-2xl p-8">
            <BookOpen className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
            <h4 className="text-base font-medium text-zinc-300">
              {searchQuery ? "No matching courses found" : "Your courses will appear here."}
            </h4>
            <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
              {searchQuery
                ? "Try searching for another keyword or clear the search filter."
                : "Ask your administrator to publish courses to start learning."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCourses.map((course) => (
              <div
                key={course.id}
                className="group flex flex-col bg-zinc-900/80 border border-zinc-800 hover:border-zinc-700/80 rounded-xl overflow-hidden shadow-lg transition-all duration-200 hover:-translate-y-1 hover:shadow-2xl flex-1"
              >
                {/* Course Thumbnail */}
                <div className="relative aspect-video w-full bg-zinc-950 overflow-hidden">
                  {course.thumbnailUrl ? (
                    <img
                      src={course.thumbnailUrl}
                      alt={course.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-violet-950/40 via-zinc-900 to-zinc-950 flex items-center justify-center text-zinc-600">
                      <Layers className="w-10 h-10 stroke-[1.5]" />
                    </div>
                  )}

                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    {course.category && (
                      <span className="px-2 py-0.5 text-[10px] font-semibold text-zinc-200 bg-black/70 backdrop-blur-md rounded border border-white/10">
                        {course.category}
                      </span>
                    )}
                  </div>

                  <div className="absolute top-2.5 right-2.5">
                    {course.isEnrolled ? (
                      <span className="px-2 py-0.5 text-[10px] font-semibold text-emerald-300 bg-emerald-950/80 backdrop-blur-md rounded border border-emerald-500/40 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        <span>Enrolled</span>
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 text-[10px] font-semibold text-zinc-300 bg-black/80 backdrop-blur-md rounded border border-zinc-700">
                        {course.priceMinor === 0
                          ? "Free"
                          : `$${((course.priceMinor || 0) / 100).toFixed(2)}`}
                      </span>
                    )}
                  </div>
                </div>

                {/* Content */}
                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <h4 className="font-semibold text-sm sm:text-base text-zinc-100 group-hover:text-violet-300 transition-colors line-clamp-2">
                      {course.title}
                    </h4>

                    {course.description && (
                      <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                        {course.description}
                      </p>
                    )}

                    <div className="flex items-center gap-2 text-xs text-zinc-500 pt-1">
                      <span>{course.sectionsCount} Sections</span>
                      <span>•</span>
                      <span>{course.totalLectures} Lectures</span>
                      <span>•</span>
                      <span>{formatDuration(course.totalDuration)}</span>
                    </div>
                  </div>

                  {/* Progress & Actions */}
                  <div className="space-y-3 pt-3 border-t border-zinc-800/80">
                    {course.isEnrolled && (
                      <div className="space-y-1">
                        <div className="flex justify-between items-center text-xs text-zinc-400">
                          <span>Progress</span>
                          <span className="font-mono font-medium text-zinc-200">
                            {course.progressPercentage}%
                          </span>
                        </div>
                        <ProgressBar progress={course.progressPercentage} size="sm" />
                      </div>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      <Link
                        href={`/courses/${course.slug}`}
                        className="flex-1 py-2 px-3 text-center text-xs font-medium text-zinc-300 hover:text-white bg-zinc-800/80 hover:bg-zinc-800 rounded-lg transition-colors"
                      >
                        Overview
                      </Link>

                      {course.isEnrolled ? (
                        <Link
                          href={
                            course.lastWatchedLecture
                              ? `/learn/${course.slug}/${course.lastWatchedLecture.id}`
                              : `/courses/${course.slug}`
                          }
                          className="py-2 px-3.5 text-center text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors flex items-center gap-1.5"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>Continue</span>
                        </Link>
                      ) : (
                        <Link
                          href={`/courses/${course.slug}`}
                          className="py-2 px-3.5 text-center text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors flex items-center gap-1.5"
                        >
                          <span>Enroll</span>
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
