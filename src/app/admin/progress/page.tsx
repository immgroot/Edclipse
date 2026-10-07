"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  BarChart3,
  Clock,
  CheckCircle2,
  Users,
  Search,
  Filter,
  Eye,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  BookOpen,
  Bookmark,
  FileText,
  Sparkles,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { formatTime } from "@/lib/utils";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";

interface ProgressSummary {
  totalStudents: number;
  activeLearners7d: number;
  avgCompletionRate: number;
  totalCompletedLectures: number;
}

interface ProgressItem {
  studentId: string;
  studentName: string;
  studentEmail: string;
  studentStatus: string;
  courseId: string;
  courseTitle: string;
  courseSlug: string;
  enrollmentType: string;
  enrollmentStatus: string;
  expiresAt: string | null;
  isUnlimited: boolean;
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
}

interface DetailLecture {
  id: string;
  title: string;
  duration: number;
  status: string;
  completed: boolean;
  currentPosition: number;
  lastWatchedAt: string | null;
  notesCount: number;
  hasBookmark: boolean;
}

interface DetailSection {
  id: string;
  title: string;
  lectures: DetailLecture[];
}

export default function AdminProgressPage() {
  const { hasCapability } = useAdminPermissions();
  const canViewCourses = hasCapability("learning.progress.courses.view");
  const canRecalculate = hasCapability("learning.progress.recalculate");
  const canExport = hasCapability("learning.progress.export");

  const [summary, setSummary] = useState<ProgressSummary | null>(null);
  const [items, setItems] = useState<ProgressItem[]>([]);
  const [coursesList, setCoursesList] = useState<{ id: string; title: string; slug: string }[]>([]);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [search, setSearch] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isRecalculating, setIsRecalculating] = useState(false);

  const handleRecalculate = async () => {
    if (!canRecalculate || isRecalculating) return;
    try {
      setIsRecalculating(true);
      const res = await fetch("/api/admin/progress", { method: "POST" });
      if (res.ok) {
        loadData();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsRecalculating(false);
    }
  };

  // Drilldown modal state
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<{
    student: { id: string; name: string; email: string };
    course: { id: string; title: string; slug: string };
    sections: DetailSection[];
  } | null>(null);

  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);
      const query = new URLSearchParams({
        page: page.toString(),
        limit: limit.toString(),
        search,
        courseId: selectedCourseId,
      });

      const res = await fetch(`/api/admin/progress?${query.toString()}`, {
        cache: "no-store",
      });

      if (res.ok) {
        const data = await res.json();
        setSummary(data.summary);
        setItems(data.items || []);
        setCoursesList(data.courses || []);
        setTotalPages(data.pagination?.totalPages || 1);
        setTotalItems(data.pagination?.total || 0);
      }
    } catch (err) {
      console.error("Failed to load progress data:", err);
    } finally {
      setIsLoading(false);
    }
  }, [page, limit, search, selectedCourseId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleOpenDetail = async (studentId: string, courseId: string) => {
    setIsDetailOpen(true);
    setDetailLoading(true);
    setDetailData(null);

    try {
      const res = await fetch(
        `/api/admin/progress?detailStudentId=${studentId}&detailCourseId=${courseId}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = await res.json();
        setDetailData(data);
      }
    } catch (err) {
      console.error("Failed to fetch detail breakdown:", err);
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in max-w-6xl">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-zinc-100 flex items-center gap-2">
          <BarChart3 className="w-6 h-6 text-amber-400" />
          <span>Student Progress Tracking</span>
        </h1>
        <p className="text-xs text-zinc-400 mt-1">
          Authoritative completion metrics, watch times, and lecture milestones for enrolled students.
        </p>
      </div>

      {/* Summary Metrics Cards */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-1">
            <span className="text-[11px] text-zinc-400 uppercase font-mono flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-violet-400" />
              <span>Total Students</span>
            </span>
            <div className="text-2xl font-bold text-zinc-100 font-mono">
              {summary.totalStudents}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-1">
            <span className="text-[11px] text-zinc-400 uppercase font-mono flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
              <span>Active (7 Days)</span>
            </span>
            <div className="text-2xl font-bold text-emerald-400 font-mono">
              {summary.activeLearners7d}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-1">
            <span className="text-[11px] text-zinc-400 uppercase font-mono flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>Avg Completion</span>
            </span>
            <div className="text-2xl font-bold text-amber-400 font-mono">
              {summary.avgCompletionRate}%
            </div>
          </div>

          <div className="p-4 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-1">
            <span className="text-[11px] text-zinc-400 uppercase font-mono flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400" />
              <span>Lectures Finished</span>
            </span>
            <div className="text-2xl font-bold text-indigo-400 font-mono">
              {summary.totalCompletedLectures}
            </div>
          </div>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800/80 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search student by name or email..."
            className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl pl-9 pr-4 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 transition-colors"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canViewCourses && (
            <select
              value={selectedCourseId}
              onChange={(e) => {
                setSelectedCourseId(e.target.value);
                setPage(1);
              }}
              className="bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-zinc-100 transition-colors"
            >
              <option value="">All Courses</option>
              {coursesList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          )}

          <select
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value));
              setPage(1);
            }}
            className="bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-zinc-100 transition-colors"
          >
            <option value="25">25 / page</option>
            <option value="50">50 / page</option>
            <option value="100">100 / page</option>
          </select>

          <button
            onClick={handleRecalculate}
            disabled={!canRecalculate || isRecalculating}
            title={canRecalculate ? "Recalculate Student Progress" : "Recalculation restricted"}
            className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors ${
              canRecalculate
                ? "bg-zinc-950 hover:bg-zinc-800 border-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                : "bg-zinc-950/40 border-zinc-800/50 text-zinc-600 cursor-not-allowed"
            }`}
          >
            <span>{isRecalculating ? "Recalculating..." : "Recalculate"}</span>
          </button>

          <button
            onClick={() => {
              if (!canExport) return;
              window.open(`/api/admin/progress?format=csv&courseId=${selectedCourseId}`, "_blank");
            }}
            disabled={!canExport}
            title={canExport ? "Export Progress CSV" : "Export capability restricted"}
            className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors ${
              canExport
                ? "bg-zinc-950 hover:bg-zinc-800 border-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                : "bg-zinc-950/40 border-zinc-800/50 text-zinc-600 cursor-not-allowed"
            }`}
          >
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl overflow-hidden">
        {isLoading ? (
          <div className="py-20 text-center text-xs text-zinc-500 font-mono">
            Loading student progress...
          </div>
        ) : items.length === 0 ? (
          <div className="py-16 text-center text-zinc-500 text-xs">
            No progress records match your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950/80 border-b border-zinc-800 text-zinc-400 uppercase font-mono text-[10px]">
                <tr>
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Course</th>
                  <th className="py-3 px-4">Progress</th>
                  <th className="py-3 px-4">Last Watched</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/50">
                {items.map((item, idx) => (
                  <tr key={`${item.studentId}-${item.courseId}-${idx}`} className="hover:bg-zinc-900/40 transition-colors">
                    {/* Student Info */}
                    <td className="py-3 px-4">
                      <div className="space-y-0.5">
                        <Link
                          href={`/admin/users/${item.studentId}`}
                          className="font-semibold text-zinc-200 hover:text-amber-400 transition-colors"
                        >
                          {item.studentName}
                        </Link>
                        <p className="text-[11px] text-zinc-500 font-mono">{item.studentEmail}</p>
                      </div>
                    </td>

                    {/* Course Info */}
                    <td className="py-3 px-4">
                      <div className="space-y-0.5">
                        <span className="font-medium text-zinc-300 line-clamp-1">
                          {item.courseTitle}
                        </span>
                        <span className="text-[10px] font-mono uppercase bg-zinc-800/80 text-zinc-400 px-1.5 py-0.5 rounded border border-zinc-700/50 inline-block">
                          {item.enrollmentType}
                        </span>
                      </div>
                    </td>

                    {/* Progress Bar & Percentage */}
                    <td className="py-3 px-4">
                      <div className="space-y-1 min-w-[130px]">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-zinc-200">
                            {item.progressPercentage}%
                          </span>
                          <span className="text-zinc-500 font-mono text-[10px]">
                            {item.completedLectures}/{item.totalLectures} completed
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-amber-500 rounded-full transition-all"
                            style={{ width: `${Math.min(100, Math.max(0, item.progressPercentage))}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    {/* Last Watched Lecture */}
                    <td className="py-3 px-4">
                      {item.lastWatchedLecture ? (
                        <div className="space-y-0.5">
                          <p className="text-zinc-300 line-clamp-1 text-[11px]">
                            {item.lastWatchedLecture.title}
                          </p>
                          <p className="text-[10px] text-zinc-500 font-mono">
                            {new Date(item.lastWatchedLecture.lastWatchedAt).toLocaleDateString()}
                          </p>
                        </div>
                      ) : (
                        <span className="text-zinc-500 text-[11px] italic">Not started yet</span>
                      )}
                    </td>

                    {/* Action Button */}
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => {
                          if (canViewCourses) handleOpenDetail(item.studentId, item.courseId);
                        }}
                        disabled={!canViewCourses}
                        title={canViewCourses ? "View Lecture Breakdown" : "Course breakdown restricted"}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                          canViewCourses
                            ? "bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
                            : "bg-zinc-800/40 text-zinc-600 cursor-not-allowed"
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5 text-amber-400" />
                        <span>Details</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-zinc-800 flex items-center justify-between text-xs text-zinc-400">
            <span>
              Showing {items.length} records (Page {page} of {totalPages})
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 font-mono text-zinc-300 font-semibold">{page}</span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Drill-down Lecture-by-Lecture Modal */}
      <Modal
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        title="Student Course Progress Breakdown"
      >
        {detailLoading || !detailData ? (
          <div className="py-12 text-center text-xs text-zinc-500 font-mono">
            Loading breakdown...
          </div>
        ) : (
          <div className="space-y-6 text-xs max-h-[70vh] overflow-y-auto pr-1">
            {/* Header info */}
            <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800/80 flex items-center justify-between">
              <div>
                <h4 className="font-bold text-zinc-100 text-sm">{detailData.student.name}</h4>
                <p className="text-[11px] text-zinc-400 font-mono">{detailData.student.email}</p>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-zinc-500 block uppercase font-mono">Course</span>
                <span className="text-amber-400 font-medium">{detailData.course.title}</span>
              </div>
            </div>

            {/* Sections & Lectures */}
            <div className="space-y-4">
              {detailData.sections.map((sec, sIdx) => (
                <div key={sec.id} className="space-y-2">
                  <div className="flex items-center gap-2 pb-1 border-b border-zinc-800/80">
                    <span className="text-[10px] font-mono text-amber-500 font-bold">
                      Section {sIdx + 1}:
                    </span>
                    <h5 className="font-semibold text-zinc-200">{sec.title}</h5>
                  </div>

                  <div className="space-y-1.5">
                    {sec.lectures.map((lec, lIdx) => (
                      <div
                        key={lec.id}
                        className={`p-2.5 rounded-lg border flex items-center justify-between gap-3 ${
                          lec.completed
                            ? "bg-emerald-950/20 border-emerald-900/40 text-emerald-300"
                            : lec.currentPosition > 0
                            ? "bg-amber-950/20 border-amber-900/40 text-amber-300"
                            : "bg-zinc-950/50 border-zinc-800/60 text-zinc-400"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {lec.completed ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          ) : (
                            <Clock className="w-4 h-4 text-zinc-500 shrink-0" />
                          )}
                          <span className="text-zinc-200 truncate font-medium">
                            {lIdx + 1}. {lec.title}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 shrink-0 font-mono text-[11px]">
                          {/* Duration & Watch progress */}
                          <span className="text-zinc-400">
                            {lec.currentPosition > 0
                              ? `${formatTime(lec.currentPosition)} / ${formatTime(lec.duration)}`
                              : formatTime(lec.duration)}
                          </span>

                          {/* Notes indicator */}
                          {lec.notesCount > 0 && (
                            <span className="flex items-center gap-0.5 text-indigo-400" title={`${lec.notesCount} notes`}>
                              <FileText className="w-3 h-3" />
                              <span>{lec.notesCount}</span>
                            </span>
                          )}

                          {/* Bookmark indicator */}
                          {lec.hasBookmark && (
                            <span title="Bookmarked">
                              <Bookmark className="w-3 h-3 text-amber-400 fill-amber-400" />
                            </span>
                          )}

                          {/* Status Badge */}
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-semibold ${
                              lec.completed
                                ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                                : lec.currentPosition > 0
                                ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                                : "bg-zinc-800 text-zinc-500 border border-zinc-700/50"
                            }`}
                          >
                            {lec.completed ? "Done" : lec.currentPosition > 0 ? "Watching" : "Unwatched"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
