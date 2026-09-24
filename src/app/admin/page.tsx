"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  BookOpen,
  FolderTree,
  Video,
  Clock,
  ArrowRight,
  TrendingUp,
  Activity,
  Plus,
  CheckCircle2,
  Play,
  Layers,
} from "lucide-react";
import { formatDuration, formatTime } from "@/lib/utils";

interface StatsData {
  totalCourses: number;
  totalSections: number;
  totalLectures: number;
  totalDurationSeconds: number;
  recentCourses: any[];
  recentActivity: any[];
}

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<StatsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadStats() {
      try {
        const res = await fetch("/api/admin/stats");
        if (res.ok) {
          const data = await res.json();
          setStats(data);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoading(false);
      }
    }
    loadStats();
  }, []);

  if (isLoading) {
    return (
      <div className="space-y-8 animate-pulse">
        <div className="h-8 w-48 bg-zinc-800 rounded" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-zinc-900 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-100">Admin Dashboard</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Platform overview, content metrics, and student activity.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/admin/courses?action=new"
            className="inline-flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-500 text-zinc-950 font-semibold text-xs rounded-xl shadow-lg shadow-amber-600/20 transition-all active:scale-95"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Create Course</span>
          </Link>
        </div>
      </div>

      {/* Metric Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Courses */}
        <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-zinc-400 uppercase">
              Total Courses
            </span>
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400">
              <BookOpen className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-zinc-100">
            {stats?.totalCourses || 0}
          </div>
        </div>

        {/* Total Sections */}
        <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-zinc-400 uppercase">
              Curriculum Sections
            </span>
            <div className="p-2 rounded-lg bg-violet-500/10 text-violet-400">
              <FolderTree className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-zinc-100">
            {stats?.totalSections || 0}
          </div>
        </div>

        {/* Total Lectures */}
        <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-zinc-400 uppercase">
              Total Lectures
            </span>
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400">
              <Video className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-zinc-100">
            {stats?.totalLectures || 0}
          </div>
        </div>

        {/* Total Learning Time */}
        <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-zinc-400 uppercase">
              Total Content Length
            </span>
            <div className="p-2 rounded-lg bg-blue-500/10 text-blue-400">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-zinc-100">
            {formatDuration(stats?.totalDurationSeconds || 0)}
          </div>
        </div>
      </div>

      {/* Two Columns: Recent Courses + Recent Student Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Recent Courses */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-200">Recent Courses</h2>
            <Link
              href="/admin/courses"
              className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1"
            >
              <span>Manage all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-zinc-850 p-2 flex-1">
            {!stats?.recentCourses || stats.recentCourses.length === 0 ? (
              <div className="text-center py-10 text-xs text-zinc-500">
                No courses created yet.
              </div>
            ) : (
              stats.recentCourses.map((c) => (
                <div
                  key={c.id}
                  className="p-3 hover:bg-zinc-900 rounded-lg transition-colors flex items-center justify-between"
                >
                  <div className="min-w-0 pr-3">
                    <h3 className="text-sm font-medium text-zinc-200 truncate">
                      {c.title}
                    </h3>
                    <div className="flex items-center gap-2 text-[11px] text-zinc-500 font-mono mt-0.5">
                      <span>{c._count?.sections || 0} sections</span>
                      <span>•</span>
                      <span className="capitalize">{c.status.toLowerCase()}</span>
                    </div>
                  </div>

                  <Link
                    href={`/admin/content?courseId=${c.id}`}
                    className="px-2.5 py-1 text-xs font-medium text-amber-300 bg-amber-950/40 border border-amber-600/30 rounded-lg hover:bg-amber-950/70 transition-colors shrink-0"
                  >
                    Edit Content
                  </Link>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right: Recent Student Activity */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-zinc-200">
                Recent Student Activity
              </h2>
            </div>
            <Link
              href="/admin/progress"
              className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1"
            >
              <span>Detailed Progress</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-zinc-850 p-2 flex-1">
            {!stats?.recentActivity || stats.recentActivity.length === 0 ? (
              <div className="text-center py-10 text-xs text-zinc-500">
                No student activity recorded yet.
              </div>
            ) : (
              stats.recentActivity.map((act) => (
                <div
                  key={act.id}
                  className="p-3 hover:bg-zinc-900 rounded-lg transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-zinc-200 truncate">
                        {act.lectureTitle}
                      </span>
                      {act.completed && (
                        <span className="text-[10px] text-emerald-400 bg-emerald-950/60 border border-emerald-800/40 px-1.5 rounded">
                          Done ✓
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400 font-mono mt-0.5 truncate">
                      {act.courseTitle} • {formatTime(act.currentPosition)} /{" "}
                      {formatTime(act.duration)}
                    </p>
                  </div>

                  <span className="text-[10px] text-zinc-400 font-mono shrink-0">
                    {new Date(act.lastWatchedAt).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
