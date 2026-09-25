"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import {
  User,
  Shield,
  Clock,
  Calendar,
  Key,
  BookOpen,
  CheckCircle2,
  AlertCircle,
  LogOut,
  Layers,
  ArrowRight,
  ExternalLink,
  Sparkles,
} from "lucide-react";

interface AccountData {
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
    status: string;
    membership: {
      type: string;
      isActive: boolean;
      isUnlimited: boolean;
      startedAt: string | null;
      expiresAt: string | null;
      daysRemaining: number;
    };
    freeCourseAllowance: {
      total: number;
      used: number;
      remaining: number;
      isUnlimited: boolean;
    };
    enrolledCoursesCount: number;
    mustChangePassword?: boolean;
  };
}

interface EnrolledCourse {
  id: string;
  courseId: string;
  title: string;
  slug: string;
  thumbnailUrl?: string;
  category?: string;
  isEnrolled: boolean;
  hasAccess: boolean;
  accessStatus: "ACTIVE" | "EXPIRED" | "REVOKED" | "NOT_ENROLLED";
  enrollmentType: string;
  grantedAt?: string | null;
  expiresAt?: string | null;
  isUnlimited: boolean;
  consumesFreeSlot: boolean;
  totalLectures: number;
  completedLectures: number;
  progressPercentage: number;
  lastWatchedLecture?: {
    id: string;
    title: string;
    sectionTitle: string;
  } | null;
  entitlement?: {
    enrollmentType: string;
    expiresAt: string | null;
    isUnlimited: boolean;
    status: string;
    consumesFreeSlot: boolean;
  } | null;
}

export default function AccountPage() {
  const router = useRouter();
  const [account, setAccount] = useState<AccountData | null>(null);
  const [enrolledCourses, setEnrolledCourses] = useState<EnrolledCourse[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Change Password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordStatus, setPasswordStatus] = useState<{
    type: "success" | "error" | null;
    message: string;
  }>({ type: null, message: "" });
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  useEffect(() => {
    async function loadAccountData() {
      try {
        const [meRes, coursesRes] = await Promise.all([
          fetch("/api/auth/me", { cache: "no-store" }),
          fetch("/api/courses", { cache: "no-store" }),
        ]);

        if (meRes.ok) {
          const meData = await meRes.json();
          setAccount(meData);
        } else {
          router.push("/login");
          return;
        }

        if (coursesRes.ok) {
          const coursesData = await coursesRes.json();
          const enrolled = (coursesData.courses || []).filter(
            (c: EnrolledCourse) => c.isEnrolled
          );
          setEnrolledCourses(enrolled);
        }
      } catch (err) {
        console.error("Account load error:", err);
      } finally {
        setIsLoading(false);
      }
    }

    loadAccountData();
  }, [router]);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isChangingPassword) return;

    if (!currentPassword) {
      setPasswordStatus({ type: "error", message: "Enter your current password." });
      return;
    }

    if (newPassword.length < 6) {
      setPasswordStatus({
        type: "error",
        message: "New password must be at least 6 characters.",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordStatus({ type: "error", message: "New passwords do not match." });
      return;
    }

    setIsChangingPassword(true);
    setPasswordStatus({ type: null, message: "" });

    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setPasswordStatus({
          type: "error",
          message: data.error || "Failed to update password.",
        });
      } else {
        setPasswordStatus({
          type: "success",
          message: "Password updated successfully!",
        });
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      }
    } catch {
      setPasswordStatus({
        type: "error",
        message: "Failed to connect to server.",
      });
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } catch {
      // ignore
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#09090b] text-zinc-100">
        <Navbar />
        <main className="max-w-4xl mx-auto px-4 py-12 space-y-6 animate-pulse">
          <div className="h-8 w-48 bg-zinc-800 rounded" />
          <div className="h-40 bg-zinc-900 border border-zinc-800 rounded-2xl" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="h-48 bg-zinc-900 border border-zinc-800 rounded-2xl" />
            <div className="h-48 bg-zinc-900 border border-zinc-800 rounded-2xl" />
          </div>
        </main>
      </div>
    );
  }

  const user = account?.user;
  const membership = user?.membership;
  const allowance = user?.freeCourseAllowance;

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col">
      <Navbar user={user ? { userId: user.id, email: user.email, name: user.name, role: user.role as any, status: user.status as any, sessionVersion: 1 } : null} />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-800">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
              Account &amp; Membership
            </h1>
            <p className="text-xs text-zinc-400 mt-1">
              Manage your private LMS account profile, membership duration, and security settings.
            </p>
          </div>

          <button
            onClick={handleLogout}
            className="self-start sm:self-auto px-3.5 py-2 text-xs font-medium text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>

        {/* User Profile Card */}
        <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-violet-600 to-indigo-600 flex items-center justify-center text-white text-xl font-bold shadow-lg shadow-violet-500/25">
              {user?.name ? user.name[0].toUpperCase() : "U"}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-zinc-100">{user?.name}</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  {user?.status}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-500/10 text-violet-400 border border-violet-500/30">
                  {user?.role}
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5 font-mono">{user?.email}</p>
            </div>
          </div>
        </div>

        {/* Membership & Free Quota Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Membership Card */}
          <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-violet-400 text-xs font-semibold uppercase tracking-wider">
                <Clock className="w-4 h-4" />
                <span>Platform Membership</span>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                  membership?.isActive
                    ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                    : "bg-rose-500/10 text-rose-300 border-rose-500/30"
                }`}
              >
                {membership?.isUnlimited
                  ? "Unlimited"
                  : membership?.isActive
                  ? "Active"
                  : "Expired"}
              </span>
            </div>

            <div>
              <div className="text-3xl font-extrabold text-zinc-100 tracking-tight">
                {membership?.isUnlimited ? (
                  "Unlimited Access"
                ) : (
                  <>
                    {membership?.daysRemaining}{" "}
                    <span className="text-sm font-normal text-zinc-400">
                      days remaining
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                {membership?.isUnlimited
                  ? "Permanent access granted by administrator."
                  : membership?.expiresAt
                  ? `Access valid until ${new Date(
                      membership.expiresAt
                    ).toLocaleDateString()}`
                  : "Standard membership"}
              </p>
            </div>

            <div className="pt-2 border-t border-zinc-800/80 text-[11px] text-zinc-500 flex items-center justify-between">
              <span>Account Type:</span>
              <span className="font-mono text-zinc-300 uppercase">
                {membership?.type || "NORMAL"}
              </span>
            </div>
          </div>

          {/* Free Course Allowance Card */}
          <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-indigo-400 text-xs font-semibold uppercase tracking-wider">
                <BookOpen className="w-4 h-4" />
                <span>Free Course Allowance</span>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-indigo-500/10 text-indigo-300 border border-indigo-500/30">
                {allowance?.isUnlimited ? "Unlimited" : "5 Allowance"}
              </span>
            </div>

            <div>
              <div className="text-3xl font-extrabold text-zinc-100 tracking-tight">
                {allowance?.isUnlimited ? (
                  "Unlimited"
                ) : (
                  <>
                    {allowance?.used}{" "}
                    <span className="text-sm font-normal text-zinc-400">
                      of {allowance?.total} used
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                {allowance?.isUnlimited
                  ? "You can enroll in any course without consuming free slots."
                  : `${allowance?.remaining} free course enrollment slot(s) remaining.`}
              </p>
            </div>

            <div className="pt-2 border-t border-zinc-800/80 text-[11px] text-zinc-500 flex items-center justify-between">
              <span>Remaining Slots:</span>
              <span className="font-mono text-zinc-300 font-semibold">
                {allowance?.isUnlimited ? "∞" : allowance?.remaining}
              </span>
            </div>
          </div>
        </div>

        {/* Active Enrolled Courses */}
        <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-violet-400" />
              <span>Enrolled Courses ({enrolledCourses.length})</span>
            </h3>
            <Link
              href="/"
              className="text-xs text-violet-400 hover:text-violet-300 flex items-center gap-1"
            >
              <span>Explore All Courses</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {enrolledCourses.length === 0 ? (
            <div className="p-6 rounded-xl bg-zinc-950/50 border border-dashed border-zinc-800 text-center">
              <p className="text-xs text-zinc-400">
                You are not enrolled in any courses yet.
              </p>
              <Link
                href="/"
                className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-500 text-white rounded-lg text-xs font-medium"
              >
                <span>Browse Courses</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {enrolledCourses.map((c) => {
                const enrollmentType = c.enrollmentType || c.entitlement?.enrollmentType || "ENROLLED";
                const isUnlimited = c.isUnlimited ?? c.entitlement?.isUnlimited ?? false;
                const expiresAt = c.expiresAt || c.entitlement?.expiresAt;
                const grantedAt = c.grantedAt;
                const status = c.accessStatus || (c.hasAccess ? "ACTIVE" : "EXPIRED");

                return (
                  <div
                    key={c.id}
                    className="p-5 rounded-xl bg-zinc-950/70 border border-zinc-800 hover:border-zinc-700/80 transition-all flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-violet-400 bg-violet-950/50 px-2 py-0.5 rounded border border-violet-800/40">
                          {enrollmentType.replace(/_/g, " ")}
                        </span>
                        <span
                          className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border ${
                            status === "ACTIVE"
                              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                              : status === "EXPIRED"
                              ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                              : "bg-rose-500/10 text-rose-400 border-rose-500/30"
                          }`}
                        >
                          {status}
                        </span>
                      </div>

                      <h4 className="text-sm font-bold text-zinc-100 line-clamp-1">
                        {c.title}
                      </h4>

                      {/* Progress bar */}
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-[11px] text-zinc-400">
                          <span>Progress</span>
                          <span className="font-semibold text-zinc-200">
                            {c.progressPercentage}%
                            {c.totalLectures > 0 && (
                              <span className="text-zinc-500 font-normal">
                                {" "}({c.completedLectures || 0}/{c.totalLectures})
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-violet-600 to-indigo-500 transition-all duration-300"
                            style={{ width: `${Math.min(100, Math.max(0, c.progressPercentage))}%` }}
                          />
                        </div>
                      </div>

                      {/* Dates meta */}
                      <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-400 pt-2 border-t border-zinc-800/60 font-mono">
                        <div>
                          <span className="text-zinc-500 block text-[10px] uppercase">Granted</span>
                          <span>{grantedAt ? new Date(grantedAt).toLocaleDateString() : "Active"}</span>
                        </div>
                        <div>
                          <span className="text-zinc-500 block text-[10px] uppercase">Expires</span>
                          <span>
                            {isUnlimited
                              ? "Unlimited"
                              : expiresAt
                              ? new Date(expiresAt).toLocaleDateString()
                              : "No expiry"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 flex items-center justify-between">
                      <Link
                        href={`/courses/${c.slug}`}
                        className="text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
                      >
                        Course Details
                      </Link>
                      <Link
                        href={
                          c.lastWatchedLecture?.id
                            ? `/learn/${c.slug}/${c.lastWatchedLecture.id}`
                            : `/courses/${c.slug}`
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-500 text-white rounded-lg text-xs font-semibold shadow-md shadow-violet-900/30 transition-colors"
                      >
                        <span>Continue Course</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Change Password Form */}
        <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-4">
          <div className="flex items-center gap-2 text-zinc-200 text-base font-bold">
            <Key className="w-4 h-4 text-violet-400" />
            <span>Security &amp; Password</span>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-4 max-w-md">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Current Password
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                required
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-violet-500 rounded-xl px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                New Password (min 6 characters)
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new password"
                required
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-violet-500 rounded-xl px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Confirm New Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                required
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-violet-500 rounded-xl px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 transition-colors"
              />
            </div>

            {passwordStatus.message && (
              <div
                className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                  passwordStatus.type === "success"
                    ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-300"
                    : "bg-rose-500/10 border border-rose-500/30 text-rose-300"
                }`}
              >
                {passwordStatus.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <span>{passwordStatus.message}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isChangingPassword}
              className="px-4 py-2.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-semibold rounded-xl shadow-lg shadow-violet-600/20 transition-all flex items-center gap-2 cursor-pointer"
            >
              {isChangingPassword ? (
                <span>Updating...</span>
              ) : (
                <>
                  <Key className="w-3.5 h-3.5" />
                  <span>Update Password</span>
                </>
              )}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
