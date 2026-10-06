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
  AlertTriangle,
  CreditCard,
  LifeBuoy,
  UserCheck,
  ShieldAlert,
  Coins,
  ArrowUpRight,
  Sparkles,
  Layers,
  Sliders,
} from "lucide-react";
import { formatDuration, formatTime } from "@/lib/utils";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";
import { LockedControl, LockedDataBadge } from "@/components/admin/LockedControl";

interface OperationalQueue {
  pendingPayments: number | null;
  pendingUsers: number | null;
  openSupportTickets: number | null;
  oldestTicketAgeMinutes: number | null;
  pendingTrialReviews: number | null;
  totalActionRequired: number;
}

interface MonthlyRevenueItem {
  amountMinor: number;
  formatted: string;
  count: number;
}

interface MonthlyRevenue {
  PKR: MonthlyRevenueItem;
  INR: MonthlyRevenueItem;
  USD: MonthlyRevenueItem;
}

interface StatsData {
  totalCourses: number | null;
  totalSections: number | null;
  totalLectures: number | null;
  totalDurationSeconds: number | null;
  recentCourses: any[];
  recentActivity: any[];
  operationalQueue?: OperationalQueue;
  monthlyRevenue?: MonthlyRevenue | null;
}

function formatWaitTime(minutes: number | null): string {
  if (minutes === null || minutes === undefined) return "Queue Clear";
  if (minutes < 60) return `${minutes}m oldest`;
  const hours = Math.floor(minutes / 60);
  const remainingMins = minutes % 60;
  if (hours < 24) return `${hours}h ${remainingMins}m oldest`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h oldest`;
}

export default function AdminDashboardPage() {
  const { can } = useAdminPermissions();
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
        <div className="h-10 w-64 bg-zinc-900 rounded-xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 bg-zinc-900/60 rounded-2xl border border-zinc-800" />
          ))}
        </div>
        <div className="h-44 bg-zinc-900/40 rounded-2xl border border-zinc-800" />
      </div>
    );
  }

  const queue = stats?.operationalQueue || {
    pendingPayments: null,
    pendingUsers: null,
    openSupportTickets: null,
    oldestTicketAgeMinutes: null,
    pendingTrialReviews: null,
    totalActionRequired: 0,
  };

  const revenue = stats?.monthlyRevenue;

  const canViewAnyQueue = Boolean(
    can("payments.verify") ||
    can("payments.view") ||
    can("support.ticket.view") ||
    can("student.approve") ||
    can("users.view") ||
    can("security.manage") ||
    can("trials.manage")
  );

  return (
    <div className="space-y-8 animate-fade-in pb-12 max-w-7xl">
      {/* 1. Header & Live Platform Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-amber-400">
            <Activity className="w-3.5 h-3.5" />
            <span>Platform Operations & Control</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-100 mt-1">
            Operations Command Center
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Real-time fulfillment triage, payment verification, student access governance, and regional commerce.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {can("membership.access_matrix.view") && (
            <Link
              href="/admin/access-matrix"
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors flex items-center gap-1.5"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Access Matrix</span>
            </Link>
          )}
          {can("courses.create") && (
            <Link
              href="/admin/courses?action=new"
              className="inline-flex items-center gap-2 px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-violet-600/25 transition-all active:scale-95"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Create Course</span>
            </Link>
          )}
        </div>
      </div>

      {/* 2. OPERATIONAL QUEUE (Attention Required) */}
      {canViewAnyQueue && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono uppercase tracking-wider text-zinc-400 font-bold">
                Action Required Queue
              </span>
              {queue.totalActionRequired > 0 ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-950/80 text-amber-300 border border-amber-800/60">
                  {queue.totalActionRequired} Action{queue.totalActionRequired > 1 ? "s" : ""} Pending
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-950/80 text-emerald-400 border border-emerald-800/60 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>All Queues Clear</span>
                </span>
              )}
            </div>
            <span className="text-[11px] text-zinc-500 font-mono">
              Auto-refreshed with server authority
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {/* Card 1: Pending Payment Proofs */}
            {(can("payments.verify") || can("payments.view")) && queue.pendingPayments !== null && (
              <Link
                href="/admin/payments?status=UNDER_REVIEW"
                className={`p-4 rounded-2xl border transition-all flex flex-col justify-between group ${
                  queue.pendingPayments > 0
                    ? "bg-amber-950/20 hover:bg-amber-950/30 border-amber-800/50 hover:border-amber-600/60 shadow-lg shadow-amber-950/20"
                    : "bg-zinc-900/60 hover:bg-zinc-900 border-zinc-800/80 hover:border-zinc-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className={`p-2 rounded-xl ${queue.pendingPayments > 0 ? "bg-amber-500/20 text-amber-400" : "bg-zinc-800 text-zinc-400"}`}>
                      <CreditCard className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-semibold text-zinc-200">Payment Proofs</span>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-zinc-300 transition-colors" />
                </div>

                <div className="mt-4 flex items-baseline justify-between">
                  <div className="text-2xl font-bold font-mono text-zinc-100">
                    {queue.pendingPayments}
                  </div>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded-md ${
                    queue.pendingPayments > 0
                      ? "bg-amber-900/60 text-amber-300 border border-amber-700/50 font-semibold"
                      : "text-zinc-500 bg-zinc-800/50"
                  }`}>
                    {queue.pendingPayments > 0 ? "Review Required" : "Up to date"}
                  </span>
                </div>
              </Link>
            )}

            {/* Card 2: Open Support Inquiries */}
            {can("support.ticket.view") && queue.openSupportTickets !== null && (
              <Link
                href="/admin/support"
                className={`p-4 rounded-2xl border transition-all flex flex-col justify-between group ${
                  queue.openSupportTickets > 0
                    ? "bg-rose-950/20 hover:bg-rose-950/30 border-rose-800/50 hover:border-rose-600/60 shadow-lg shadow-rose-950/20"
                    : "bg-zinc-900/60 hover:bg-zinc-900 border-zinc-800/80 hover:border-zinc-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className={`p-2 rounded-xl ${queue.openSupportTickets > 0 ? "bg-rose-500/20 text-rose-400" : "bg-zinc-800 text-zinc-400"}`}>
                      <LifeBuoy className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-semibold text-zinc-200">Support Desk</span>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-zinc-300 transition-colors" />
                </div>

                <div className="mt-4 flex items-baseline justify-between">
                  <div className="text-2xl font-bold font-mono text-zinc-100">
                    {queue.openSupportTickets}
                  </div>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded-md ${
                    queue.openSupportTickets > 0
                      ? "bg-rose-900/60 text-rose-300 border border-rose-700/50 font-semibold"
                      : "text-zinc-500 bg-zinc-800/50"
                  }`}>
                    {formatWaitTime(queue.oldestTicketAgeMinutes)}
                  </span>
                </div>
              </Link>
            )}

            {/* Card 3: Pending Student Approvals */}
            {(can("student.approve") || can("users.view")) && queue.pendingUsers !== null && (
              <Link
                href="/admin/users?status=PENDING"
                className={`p-4 rounded-2xl border transition-all flex flex-col justify-between group ${
                  queue.pendingUsers > 0
                    ? "bg-blue-950/20 hover:bg-blue-950/30 border-blue-800/50 hover:border-blue-600/60 shadow-lg shadow-blue-950/20"
                    : "bg-zinc-900/60 hover:bg-zinc-900 border-zinc-800/80 hover:border-zinc-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className={`p-2 rounded-xl ${queue.pendingUsers > 0 ? "bg-blue-500/20 text-blue-400" : "bg-zinc-800 text-zinc-400"}`}>
                      <UserCheck className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-semibold text-zinc-200">Student Approvals</span>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-zinc-300 transition-colors" />
                </div>

                <div className="mt-4 flex items-baseline justify-between">
                  <div className="text-2xl font-bold font-mono text-zinc-100">
                    {queue.pendingUsers}
                  </div>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded-md ${
                    queue.pendingUsers > 0
                      ? "bg-blue-900/60 text-blue-300 border border-blue-700/50 font-semibold"
                      : "text-zinc-500 bg-zinc-800/50"
                  }`}>
                    {queue.pendingUsers > 0 ? "Pending Verify" : "All Approved"}
                  </span>
                </div>
              </Link>
            )}

            {/* Card 4: Free Trial Security Reviews */}
            {(can("security.manage") || can("trials.manage") || can("users.view")) && queue.pendingTrialReviews !== null && (
              <Link
                href="/admin/trial-reviews"
                className={`p-4 rounded-2xl border transition-all flex flex-col justify-between group ${
                  queue.pendingTrialReviews > 0
                    ? "bg-violet-950/20 hover:bg-violet-950/30 border-violet-800/50 hover:border-violet-600/60 shadow-lg shadow-violet-950/20"
                    : "bg-zinc-900/60 hover:bg-zinc-900 border-zinc-800/80 hover:border-zinc-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className={`p-2 rounded-xl ${queue.pendingTrialReviews > 0 ? "bg-violet-500/20 text-violet-400" : "bg-zinc-800 text-zinc-400"}`}>
                      <ShieldAlert className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-semibold text-zinc-200">Trial Reviews</span>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-zinc-300 transition-colors" />
                </div>

                <div className="mt-4 flex items-baseline justify-between">
                  <div className="text-2xl font-bold font-mono text-zinc-100">
                    {queue.pendingTrialReviews}
                  </div>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded-md ${
                    queue.pendingTrialReviews > 0
                      ? "bg-violet-900/60 text-violet-300 border border-violet-700/50 font-semibold"
                      : "text-zinc-500 bg-zinc-800/50"
                  }`}>
                    {queue.pendingTrialReviews > 0 ? "Security Flag" : "Clean"}
                  </span>
                </div>
              </Link>
            )}
          </div>
        </div>
      )}

      {/* 3. MULTI-CURRENCY REGIONAL REVENUE SNAPSHOT */}
      {(can("payments.view") || can("orders.view")) && revenue && (
        <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-800/80 pb-3">
            <div className="flex items-center gap-2">
              <Coins className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-bold text-zinc-100">
                Current Month Regional Gross Settlement
              </h2>
            </div>
            <span className="text-[11px] font-mono text-zinc-400">
              Authoritative Ledgers • Zero Automated FX Conversion
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
            {/* PKR Card */}
            <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800/80 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-zinc-400 uppercase font-semibold">
                  Pakistan (PKR)
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950/50 text-emerald-400 border border-emerald-800/40">
                  PK Region
                </span>
              </div>
              <div>
                <div className="text-2xl font-bold font-mono text-zinc-100">
                  <LockedDataBadge
                    capability="console.dashboard.kpi.financial_data"
                    value={revenue.PKR.formatted}
                    maskedPlaceholder="Restricted"
                  />
                </div>
                <span className="text-[11px] text-zinc-500 font-mono mt-0.5 block">
                  {revenue.PKR.count} verified settlement{revenue.PKR.count === 1 ? "" : "s"}
                </span>
              </div>
            </div>

            {/* INR Card */}
            <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800/80 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-zinc-400 uppercase font-semibold">
                  India (INR)
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-950/50 text-sky-400 border border-sky-800/40">
                  IN Region
                </span>
              </div>
              <div>
                <div className="text-2xl font-bold font-mono text-zinc-100">
                  <LockedDataBadge
                    capability="console.dashboard.kpi.financial_data"
                    value={revenue.INR.formatted}
                    maskedPlaceholder="Restricted"
                  />
                </div>
                <span className="text-[11px] text-zinc-500 font-mono mt-0.5 block">
                  {revenue.INR.count} verified settlement{revenue.INR.count === 1 ? "" : "s"}
                </span>
              </div>
            </div>

            {/* USD Card */}
            <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800/80 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-zinc-400 uppercase font-semibold">
                  Global (USD)
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-violet-950/50 text-violet-400 border border-violet-800/40">
                  Default Global
                </span>
              </div>
              <div>
                <div className="text-2xl font-bold font-mono text-zinc-100">
                  <LockedDataBadge
                    capability="console.dashboard.kpi.financial_data"
                    value={revenue.USD.formatted}
                    maskedPlaceholder="Restricted"
                  />
                </div>
                <span className="text-[11px] text-zinc-500 font-mono mt-0.5 block">
                  {revenue.USD.count} verified settlement{revenue.USD.count === 1 ? "" : "s"}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. PLATFORM CONTENT & CURRICULUM METRICS */}
      {can("courses.view") && stats?.totalCourses !== null && (
        <div className="space-y-3">
          <h2 className="text-xs font-mono uppercase tracking-wider text-zinc-400 font-bold">
            Curriculum & Content Inventory
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Total Courses */}
            <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-zinc-400 uppercase">
                  Published Courses
                </span>
                <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400">
                  <BookOpen className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold text-zinc-100 font-mono">
                {stats?.totalCourses || 0}
              </div>
            </div>

            {/* Total Sections */}
            <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-zinc-400 uppercase">
                  Curriculum Sections
                </span>
                <div className="p-2 rounded-xl bg-violet-500/10 text-violet-400">
                  <FolderTree className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold text-zinc-100 font-mono">
                {stats?.totalSections || 0}
              </div>
            </div>

            {/* Total Lectures */}
            <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-zinc-400 uppercase">
                  Lectures & Labs
                </span>
                <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400">
                  <Video className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold text-zinc-100 font-mono">
                {stats?.totalLectures || 0}
              </div>
            </div>

            {/* Total Content Length */}
            <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-zinc-400 uppercase">
                  Video Library Duration
                </span>
                <div className="p-2 rounded-xl bg-blue-500/10 text-blue-400">
                  <Clock className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold font-mono text-zinc-100">
                {formatDuration(stats?.totalDurationSeconds || 0)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. TWO COLUMNS: Recent Courses + Recent Student Activity */}
      {(can("courses.view") || can("analytics.view")) && (
        <div className={`grid grid-cols-1 ${can("courses.view") && can("analytics.view") ? "lg:grid-cols-2" : ""} gap-6`}>
          {/* Left: Recent Courses */}
          {can("courses.view") && (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-hidden flex flex-col">
              <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-200">Recent Curricula</h2>
                <Link
                  href="/admin/courses"
                  className="text-xs text-violet-400 hover:text-violet-300 flex items-center gap-1 font-semibold"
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
                      className="p-3 hover:bg-zinc-900 rounded-xl transition-colors flex items-center justify-between"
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

                      {can("courses.curriculum.manage") && (
                        <Link
                          href={`/admin/content?courseId=${c.id}`}
                          className="px-2.5 py-1 text-xs font-semibold text-violet-300 bg-violet-950/40 border border-violet-600/30 rounded-lg hover:bg-violet-900/60 transition-colors shrink-0"
                        >
                          Edit Content
                        </Link>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Right: Recent Student Activity */}
          {can("analytics.view") && (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-hidden flex flex-col">
              <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-400" />
                  <h2 className="text-sm font-semibold text-zinc-200">
                    Real-Time Learning Pulse
                  </h2>
                </div>
                <Link
                  href="/admin/progress"
                  className="text-xs text-violet-400 hover:text-violet-300 flex items-center gap-1 font-semibold"
                >
                  <span>Full Activity</span>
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
                      className="p-3 hover:bg-zinc-900 rounded-xl transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-zinc-200 truncate">
                            {act.lectureTitle}
                          </span>
                          {act.completed && (
                            <span className="text-[10px] text-emerald-400 bg-emerald-950/60 border border-emerald-800/40 px-1.5 rounded">
                              Completed ✓
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-400 font-mono mt-0.5 truncate">
                          {act.userName || "Student"} • {act.courseTitle} • {formatTime(act.currentPosition)} /{" "}
                          {formatTime(act.duration)}
                        </p>
                      </div>

                      <span className="text-[10px] text-zinc-500 font-mono shrink-0">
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
          )}
        </div>
      )}
    </div>
  );
}
