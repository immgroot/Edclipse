"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  BarChart3,
  Clock,
  CheckCircle2,
  Layers,
  ArrowRight,
  User,
  ExternalLink,
} from "lucide-react";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { formatTime } from "@/lib/utils";

interface StudentReport {
  studentId: string;
  studentName: string;
  courses: {
    courseId: string;
    courseTitle: string;
    courseSlug: string;
    courseStatus: string;
    totalLectures: number;
    completedLectures: number;
    progressPercentage: number;
    lastWatchedLecture?: {
      title: string;
      sectionTitle: string;
      currentPosition: number;
      duration: number;
      lastWatchedAt: string;
    } | null;
  }[];
}

export default function AdminProgressPage() {
  const [reports, setReports] = useState<StudentReport[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/admin/progress");
        if (res.ok) {
          const data = await res.json();
          setReports(data.reports || []);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoading(false);
      }
    }
    load();
  }, []);

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-zinc-100 flex items-center gap-2">
          <BarChart3 className="w-6 h-6 text-amber-400" />
          <span>Student Progress Tracking</span>
        </h1>
        <p className="text-xs text-zinc-400 mt-1">
          Monitor your study partner&apos;s progress, completion milestones, and recent activity.
        </p>
      </div>

      {isLoading ? (
        <div className="text-center py-20 text-xs text-zinc-500 font-mono">
          Loading progress metrics...
        </div>
      ) : reports.length === 0 ? (
        <div className="text-center py-16 bg-zinc-900/30 border border-dashed border-zinc-800 rounded-2xl p-8 space-y-2">
          <User className="w-10 h-10 text-zinc-600 mx-auto" />
          <h3 className="text-base font-medium text-zinc-300">
            No student activity recorded yet.
          </h3>
          <p className="text-xs text-zinc-500 max-w-sm mx-auto">
            Once a student logs in and begins watching lectures, completion metrics and timestamps will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {reports.map((report) => (
            <div key={report.studentId} className="space-y-4">
              <div className="flex items-center gap-2 border-b border-zinc-800 pb-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <h3 className="text-sm font-semibold text-zinc-200">
                  {report.studentName}
                </h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {report.courses.map((c) => (
                  <div
                    key={c.courseId}
                    className="p-5 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h4 className="font-semibold text-sm text-zinc-100 line-clamp-1">
                          {c.courseTitle}
                        </h4>
                        <span className="text-[11px] font-mono text-zinc-500">
                          {c.completedLectures} of {c.totalLectures} lectures completed
                        </span>
                      </div>
                      <span className="text-base font-mono font-bold text-amber-400">
                        {c.progressPercentage}%
                      </span>
                    </div>

                    <ProgressBar
                      progress={c.progressPercentage}
                      color="amber"
                      size="md"
                    />

                    {/* Last Watched Info */}
                    {c.lastWatchedLecture ? (
                      <div className="bg-zinc-950/60 p-3 rounded-lg border border-zinc-850 space-y-1">
                        <span className="text-[10px] uppercase font-mono text-zinc-500 block">
                          Last watched:
                        </span>
                        <p className="text-xs font-medium text-zinc-200 truncate">
                          {c.lastWatchedLecture.title}
                        </p>
                        <div className="flex items-center justify-between text-[11px] text-zinc-500 font-mono pt-1">
                          <span>
                            {formatTime(c.lastWatchedLecture.currentPosition)} /{" "}
                            {formatTime(c.lastWatchedLecture.duration)}
                          </span>
                          <span>
                            {new Date(
                              c.lastWatchedLecture.lastWatchedAt
                            ).toLocaleDateString(undefined, {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="text-[11px] text-zinc-500 italic">
                        Not started yet.
                      </div>
                    )}

                    <div className="pt-2 flex justify-end">
                      <Link
                        href={`/courses/${c.courseSlug}`}
                        target="_blank"
                        className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1 font-medium"
                      >
                        <span>View Course</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
