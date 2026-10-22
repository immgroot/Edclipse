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

  // Detail Drilldown Modal State
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<{
    student: { id: string; name: string; email: string };
    course: { id: string; title: string };
    sections: DetailSection[];
  } | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        limit: limit.toString(),
      });
      if (search) params.set("search", search);
      if (selectedCourseId) params.set("courseId", selectedCourseId);

      const res = await fetch(`/api/admin/progress?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setSummary(data.summary || null);
        setItems(data.items || []);
        setTotalPages(data.pagination?.totalPages || 1);
        setTotalItems(data.pagination?.totalItems || 0);
      }
    } catch (err) {
      console.error("Failed to fetch progress metrics:", err);
    } finally {
      setIsLoading(false);
    }
  }, [page, limit, search, selectedCourseId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Load courses list for the dropdown filter
  useEffect(() => {
    async function loadCourses() {
      try {
        const res = await fetch("/api/admin/courses?limit=100", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          setCoursesList(data.courses || []);
        }
      } catch (err) {
        console.error("Failed to load courses filter:", err);
      }
    }
    loadCourses();
  }, []);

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
    <div className="space-y-6 animate-fade-in max-w-7xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b dark:border-[#272732] border-stone-200 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-500 dark:text-violet-400 font-semibold">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Learning Telemetry</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-100 mt-1">
            Student Progress Telemetry
          </h1>
          <p className="text-xs text-stone-600 dark:text-stone-400 mt-1">
            Authoritative completion metrics, watch times, and lecture milestones for enrolled students.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleRecalculate}
            disabled={!canRecalculate || isRecalculating}
            title={canRecalculate ? "Recalculate Student Progress" : "Recalculation restricted"}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
              canRecalculate
                ? "dark:bg-[#181824] bg-stone-100 hover:dark:bg-[#202030] hover:bg-stone-200 dark:text-stone-200 text-stone-800 border dark:border-[#272732] border-stone-200 cursor-pointer shadow-xs active:scale-95"
                : "opacity-40 border dark:border-[#272732] border-stone-200 dark:text-stone-600 text-stone-400 cursor-not-allowed"
            }`}
          >
            <span>{isRecalculating ? "Recalculating..." : "Recalculate Telemetry"}</span>
          </button>

          <button
            onClick={() => {
              if (!canExport) return;
              window.open(`/api/admin/progress?format=csv&courseId=${selectedCourseId}`, "_blank");
            }}
            disabled={!canExport}
            title={canExport ? "Export Progress CSV" : "Export capability restricted"}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
              canExport
                ? "bg-violet-600 hover:bg-violet-500 text-white shadow-lg shadow-violet-600/20 cursor-pointer active:scale-95"
                : "opacity-40 bg-stone-300 dark:bg-stone-800 text-stone-500 cursor-not-allowed"
            }`}
          >
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Summary Metrics Cards */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xs space-y-1">
            <span className="text-[11px] text-stone-500 dark:text-stone-400 uppercase font-mono flex items-center gap-1.5 font-bold">
              <Users className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400" />
              <span>Total Students</span>
            </span>
            <div className="text-2xl font-bold text-stone-900 dark:text-stone-100 font-mono">
              {summary.totalStudents.toLocaleString()}
            </div>
          </div>

          <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xs space-y-1">
            <span className="text-[11px] text-stone-500 dark:text-stone-400 uppercase font-mono flex items-center gap-1.5 font-bold">
              <Clock className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
              <span>Active (7 Days)</span>
            </span>
            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 font-mono">
              {summary.activeLearners7d.toLocaleString()}
            </div>
          </div>

          <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xs space-y-1">
            <span className="text-[11px] text-stone-500 dark:text-stone-400 uppercase font-mono flex items-center gap-1.5 font-bold">
              <Sparkles className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
              <span>Avg Completion</span>
            </span>
            <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 font-mono">
              {summary.avgCompletionRate}%
            </div>
          </div>

          <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xs space-y-1">
            <span className="text-[11px] text-stone-500 dark:text-stone-400 uppercase font-mono flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400" />
              <span>Lectures Finished</span>
            </span>
            <div className="text-2xl font-bold text-violet-600 dark:text-violet-400 font-mono">
              {summary.totalCompletedLectures.toLocaleString()}
            </div>
          </div>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="p-3.5 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xs flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400 dark:text-stone-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search student by name or email..."
            className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 focus:border-violet-500 focus:ring-1 focus:ring-violet-500/20 rounded-xl pl-9 pr-4 py-2 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 transition-colors"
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
              className="dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 focus:border-violet-500 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 transition-colors"
            >
              <option value="">All Courses ({coursesList.length})</option>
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
            className="dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 focus:border-violet-500 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 transition-colors"
          >
            <option value="25">25 / page</option>
            <option value="50">50 / page</option>
            <option value="100">100 / page</option>
          </select>
        </div>
      </div>

      {/* Table - High Density DEC-020 */}
      <div className="rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="py-20 text-center text-xs text-stone-500 dark:text-stone-400 font-mono">
            Loading student progress telemetry...
          </div>
        ) : items.length === 0 ? (
          <div className="py-16 text-center text-stone-500 dark:text-stone-400 text-xs">
            No progress records match your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="dark:bg-[#181824] bg-stone-50 border-b dark:border-[#272732] border-stone-200 dark:text-stone-400 text-stone-500 uppercase font-mono text-[10px]">
                <tr>
                  <th className="py-2.5 px-4 font-bold">Student</th>
                  <th className="py-2.5 px-4 font-bold">Course</th>
                  <th className="py-2.5 px-4 font-bold">Progress</th>
                  <th className="py-2.5 px-4 font-bold">Last Watched</th>
                  <th className="py-2.5 px-4 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-[#272732] divide-stone-100 font-sans">
                {items.map((item, idx) => (
                  <tr
                    key={`${item.studentId}-${item.courseId}-${idx}`}
                    className="h-10 hover:dark:bg-[#181824]/60 hover:bg-stone-50/80 transition-colors"
                  >
                    {/* Student Info */}
                    <td className="py-2 px-4">
                      <div className="space-y-0.5">
                        <Link
                          href={`/admin/users/${item.studentId}`}
                          className="font-semibold text-stone-900 dark:text-stone-100 hover:text-violet-600 dark:hover:text-violet-400 transition-colors"
                        >
                          {item.studentName}
                        </Link>
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 font-mono">{item.studentEmail}</p>
                      </div>
                    </td>

                    {/* Course Info */}
                    <td className="py-2 px-4">
                      <div className="space-y-0.5 max-w-xs">
                        <span className="font-medium text-stone-800 dark:text-stone-200 truncate block">
                          {item.courseTitle}
                        </span>
                        <span className="text-[10px] font-mono uppercase dark:bg-[#181824] bg-stone-100 text-stone-600 dark:text-stone-400 px-1.5 py-0.5 rounded border dark:border-[#272732] border-stone-200 inline-block">
                          {item.enrollmentType}
                        </span>
                      </div>
                    </td>

                    {/* Progress Bar & Percentage */}
                    <td className="py-2 px-4">
                      <div className="space-y-1 min-w-[130px]">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-stone-900 dark:text-stone-100 font-mono">
                            {item.progressPercentage}%
                          </span>
                          <span className="text-stone-500 dark:text-stone-400 font-mono text-[10px]">
                            {item.completedLectures}/{item.totalLectures} done
                          </span>
                        </div>
                        <div className="h-1.5 w-full dark:bg-[#272732] bg-stone-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-violet-600 dark:bg-violet-500 rounded-full transition-all"
                            style={{ width: `${Math.min(100, Math.max(0, item.progressPercentage))}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    {/* Last Watched Lecture */}
                    <td className="py-2 px-4">
                      {item.lastWatchedLecture ? (
                        <div className="space-y-0.5 max-w-xs">
                          <p className="text-stone-800 dark:text-stone-200 truncate text-[11px] font-medium">
                            {item.lastWatchedLecture.title}
                          </p>
                          <p className="text-[10px] text-stone-500 dark:text-stone-400 font-mono">
                            {new Date(item.lastWatchedLecture.lastWatchedAt).toLocaleDateString()}
                          </p>
                        </div>
                      ) : (
                        <span className="text-stone-400 dark:text-stone-500 text-[11px] italic">Not started yet</span>
                      )}
                    </td>

                    {/* Action Button */}
                    <td className="py-2 px-4 text-right">
                      <button
                        onClick={() => {
                          if (canViewCourses) handleOpenDetail(item.studentId, item.courseId);
                        }}
                        disabled={!canViewCourses}
                        title={canViewCourses ? "View Lecture Breakdown" : "Course breakdown restricted"}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                          canViewCourses
                            ? "dark:bg-[#181824] bg-stone-100 hover:dark:bg-[#202030] hover:bg-stone-200 text-stone-800 dark:text-stone-200 border dark:border-[#272732] border-stone-200 cursor-pointer shadow-xs active:scale-95"
                            : "opacity-40 dark:bg-[#181824] bg-stone-100 text-stone-400 dark:text-stone-600 cursor-not-allowed border dark:border-[#272732] border-stone-200"
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400" />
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
          <div className="p-3.5 border-t dark:border-[#272732] border-stone-200 flex items-center justify-between text-xs text-stone-500 dark:text-stone-400 dark:bg-[#181824]/30 bg-stone-50/50">
            <span>
              Showing {items.length} records (Page {page} of {totalPages})
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="p-1.5 rounded-lg dark:bg-[#181824] bg-white hover:dark:bg-[#202030] hover:bg-stone-100 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-200 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 font-mono text-stone-900 dark:text-stone-100 font-semibold">{page}</span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="p-1.5 rounded-lg dark:bg-[#181824] bg-white hover:dark:bg-[#202030] hover:bg-stone-100 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-200 disabled:opacity-40 transition-colors cursor-pointer"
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
          <div className="py-12 text-center text-xs text-stone-500 dark:text-stone-400 font-mono">
            Loading telemetry breakdown...
          </div>
        ) : (
          <div className="space-y-6 text-xs max-h-[70vh] overflow-y-auto pr-1">
            {/* Header info */}
            <div className="p-3.5 rounded-xl dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 flex items-center justify-between">
              <div>
                <h4 className="font-bold text-stone-900 dark:text-stone-100 text-sm">{detailData.student.name}</h4>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 font-mono">{detailData.student.email}</p>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-stone-400 dark:text-stone-500 block uppercase font-mono font-bold">Course</span>
                <span className="text-violet-600 dark:text-violet-400 font-semibold">{detailData.course.title}</span>
              </div>
            </div>

            {/* Sections & Lectures */}
            <div className="space-y-4">
              {detailData.sections.map((sec, sIdx) => (
                <div key={sec.id} className="space-y-2">
                  <div className="flex items-center gap-2 pb-1 border-b dark:border-[#272732] border-stone-200">
                    <span className="text-[10px] font-mono text-violet-600 dark:text-violet-400 font-bold">
                      Section {sIdx + 1}:
                    </span>
                    <h5 className="font-semibold text-stone-800 dark:text-stone-200">{sec.title}</h5>
                  </div>

                  <div className="space-y-1.5">
                    {sec.lectures.map((lec, lIdx) => (
                      <div
                        key={lec.id}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                          lec.completed
                            ? "dark:bg-emerald-950/20 bg-emerald-50/60 dark:border-emerald-800/40 border-emerald-200 text-emerald-800 dark:text-emerald-300"
                            : lec.currentPosition > 0
                            ? "dark:bg-amber-950/20 bg-amber-50/60 dark:border-amber-800/40 border-amber-200 text-amber-800 dark:text-amber-300"
                            : "dark:bg-[#181824]/60 bg-stone-50/60 dark:border-[#272732] border-stone-200 text-stone-600 dark:text-stone-400"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {lec.completed ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <Clock className="w-4 h-4 text-stone-400 dark:text-stone-500 shrink-0" />
                          )}
                          <span className="text-stone-900 dark:text-stone-100 truncate font-medium">
                            {lIdx + 1}. {lec.title}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 shrink-0 font-mono text-[11px]">
                          {/* Duration & Watch progress */}
                          <span className="text-stone-500 dark:text-stone-400">
                            {lec.currentPosition > 0
                              ? `${formatTime(lec.currentPosition)} / ${formatTime(lec.duration)}`
                              : formatTime(lec.duration)}
                          </span>

                          {/* Notes indicator */}
                          {lec.notesCount > 0 && (
                            <span className="flex items-center gap-0.5 text-violet-500 dark:text-violet-400" title={`${lec.notesCount} notes`}>
                              <FileText className="w-3 h-3" />
                              <span>{lec.notesCount}</span>
                            </span>
                          )}

                          {/* Bookmark indicator */}
                          {lec.hasBookmark && (
                            <span title="Bookmarked">
                              <Bookmark className="w-3 h-3 text-amber-500 fill-amber-500" />
                            </span>
                          )}

                          {/* Status Badge */}
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-semibold ${
                              lec.completed
                                ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
                                : lec.currentPosition > 0
                                ? "bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30"
                                : "dark:bg-[#12121a] bg-stone-200 text-stone-600 dark:text-stone-400 border dark:border-[#272732] border-stone-300"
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
