"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  User,
  Shield,
  ShieldCheck,
  Zap,
  Clock,
  Wallet,
  Award,
  Layers,
  ArrowRight,
  RefreshCw,
  ExternalLink,
  Laptop,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  BookOpen,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useSiteSettings } from "@/hooks/useSiteSettings";

interface EnrolledCourse {
  id: string;
  title: string;
  slug: string;
  progressPercentage: number;
  totalLectures: number;
  completedLectures: number;
  grantedAt?: string;
  expiresAt?: string;
  enrollmentType?: string;
  accessStatus?: string;
  hasAccess?: boolean;
  isUnlimited?: boolean;
  lastWatchedLecture?: {
    id: string;
    title: string;
  };
  entitlement?: any;
}

export default function AccountOverviewPage() {
  const router = useRouter();
  const { settings } = useSiteSettings();
  const [loading, setLoading] = useState(true);
  const [account, setAccount] = useState<any>(null);
  const [walletBalanceFormatted, setWalletBalanceFormatted] = useState("$0.00");
  const [walletBalanceMinor, setWalletBalanceMinor] = useState(0);
  const [loyaltyPoints, setLoyaltyPoints] = useState(0);
  const [totalReferrals, setTotalReferrals] = useState(0);
  const [activeSessionsCount, setActiveSessionsCount] = useState(1);
  const [enrolledCourses, setEnrolledCourses] = useState<EnrolledCourse[]>([]);

  const fetchOverviewData = async () => {
    try {
      setLoading(true);
      const [meRes, coursesRes, walletRes, loyaltyRes, sessionsRes] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }),
        fetch("/api/courses", { cache: "no-store" }),
        fetch("/api/wallet", { cache: "no-store" }).catch(() => null),
        fetch("/api/loyalty", { cache: "no-store" }).catch(() => null),
        fetch("/api/auth/sessions", { cache: "no-store" }).catch(() => null),
      ]);

      if (meRes.ok) {
        const meData = await meRes.json();
        setAccount(meData);
      } else {
        router.push("/login");
        return;
      }

      if (coursesRes?.ok) {
        const cData = await coursesRes.json();
        const enrolled = (cData.courses || []).filter((c: any) => c.isEnrolled);
        setEnrolledCourses(enrolled);
      }

      if (walletRes?.ok) {
        const wData = await walletRes.json();
        setWalletBalanceFormatted(wData.walletBalanceFormatted || "$0.00");
        setWalletBalanceMinor(wData.walletBalanceMinor || 0);
      }

      if (loyaltyRes?.ok) {
        const lData = await loyaltyRes.json();
        setLoyaltyPoints(lData.loyaltyPoints || 0);
        setTotalReferrals(lData.stats?.totalReferrals || 0);
      }

      if (sessionsRes?.ok) {
        const sData = await sessionsRes.json();
        const activeCount = sData.activeCount ?? (sData.sessions || []).filter((s: any) => s.isActive !== false).length;
        setActiveSessionsCount(activeCount || 1);
      }
    } catch (err) {
      console.error("Failed to load account overview:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverviewData();
  }, []);

  const user = account?.user;
  const isMfaEnabled = Boolean(user?.mfaEnabled);
  const devicePolicy = user?.devicePolicy || "SINGLE_DEVICE";

  // Authoritative Membership calculation
  const now = new Date();
  const membershipType = user?.membership?.type || user?.membershipType || "NONE";
  const membershipExpiresAt = user?.membership?.expiresAt || user?.membershipExpiresAt;

  const hasActiveMembership =
    user?.membership?.isActive ??
    user?.hasActiveMembership ??
    (membershipType === "UNLIMITED" ||
      Boolean(membershipExpiresAt && new Date(membershipExpiresAt) > now));

  let membershipDaysRemaining =
    user?.membership?.daysRemaining ??
    user?.daysRemaining ??
    0;

  if (!membershipDaysRemaining && membershipExpiresAt && new Date(membershipExpiresAt) > now) {
    membershipDaysRemaining = Math.ceil(
      (new Date(membershipExpiresAt).getTime() - now.getTime()) /
        (1000 * 60 * 60 * 24)
    );
  }

  const freeCourseAllowance = user?.freeCourseAllowance ?? 0;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <Navbar user={user} />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Navigation Breadcrumb & Quick Subpage Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-2.5">
              <User className="w-6 h-6 text-violet-400" />
              <span>Account Overview</span>
            </h1>
            <p className="text-xs text-zinc-400 mt-1">
              Your platform access, security status, and educational profile.
            </p>
          </div>

          {/* Quick Subpage Navigation */}
          <div className="flex items-center gap-1.5 bg-zinc-900/80 p-1 rounded-xl border border-zinc-800 text-xs font-medium">
            <span className="px-3 py-1.5 rounded-lg bg-zinc-800 text-violet-400 border border-zinc-700 whitespace-nowrap">
              Overview
            </span>
            <Link
              href="/account/security"
              className="px-3 py-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 transition-colors whitespace-nowrap"
            >
              Security &amp; Sessions
            </Link>
            <Link
              href="/wallet"
              className="px-3 py-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 transition-colors whitespace-nowrap"
            >
              Wallet &amp; Payments
            </Link>
            <Link
              href="/rewards"
              className="px-3 py-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 transition-colors whitespace-nowrap"
            >
              Rewards
            </Link>
            <Link
              href="/subscribe"
              className="px-3 py-1.5 rounded-lg text-violet-400 hover:text-violet-300 hover:bg-violet-950/40 transition-colors whitespace-nowrap"
            >
              Subscribe Store
            </Link>
          </div>
        </div>

        {/* Profile Header Card */}
        <div className="p-6 sm:p-7 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 flex items-center justify-center text-white font-black text-xl shadow-lg shadow-violet-900/30 shrink-0">
              {user?.name ? user.name[0].toUpperCase() : "U"}
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-zinc-100 truncate">{user?.name || "Student"}</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-mono">
                  {user?.status || "ACTIVE"}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-500/10 text-violet-400 border border-violet-500/30 font-mono">
                  {user?.role || "STUDENT"}
                </span>
              </div>
              <p className="text-xs text-zinc-400 font-mono">{user?.email}</p>
            </div>
          </div>

          <button
            onClick={fetchOverviewData}
            disabled={loading}
            className="self-start sm:self-auto p-2 text-zinc-400 hover:text-zinc-200 rounded-xl hover:bg-zinc-800 border border-zinc-800 transition-colors cursor-pointer"
            title="Refresh Account Details"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* 4 Summary Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* 1. Membership Snapshot */}
          <div className="p-6 rounded-2xl bg-zinc-900/70 border border-zinc-800 hover:border-zinc-700 transition-all flex flex-col justify-between space-y-4 shadow-lg">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-zinc-300 text-sm font-bold">
                  <Zap className="w-4 h-4 text-violet-400" />
                  <span>Platform Membership</span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider ${
                    hasActiveMembership
                      ? "bg-violet-500/10 text-violet-300 border-violet-500/30"
                      : "bg-zinc-800 text-zinc-400 border-zinc-700"
                  }`}
                >
                  {membershipType === "UNLIMITED"
                    ? "Unlimited Access"
                    : hasActiveMembership
                    ? "Active Plan"
                    : "No Active Plan"}
                </span>
              </div>

              <div className="pt-1">
                {hasActiveMembership ? (
                  <div className="space-y-1">
                    <p className="text-2xl font-black font-mono text-zinc-100">
                      {membershipType === "UNLIMITED" ? "Lifetime Unlimited" : `${membershipDaysRemaining} Days Left`}
                    </p>
                    <p className="text-xs text-zinc-400">
                      Course Selection Allowance:{" "}
                      <strong className="text-emerald-400 font-mono">{freeCourseAllowance} slots</strong>
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-lg font-bold text-zinc-200">No active subscription</p>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Choose an access plan to unlock video lectures, curriculum materials, and course selections.
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between">
              <span className="text-[11px] text-zinc-500 font-mono">
                {membershipType === "UNLIMITED"
                  ? "Status: Lifetime Unlimited"
                  : membershipExpiresAt
                  ? `Expires: ${new Date(membershipExpiresAt).toLocaleDateString()}`
                  : "Status: Inactive"}
              </span>
              <Link
                href="/subscribe"
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white shadow-md shadow-violet-900/30 transition-all flex items-center gap-1.5"
              >
                <span>Manage Membership</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* 2. Wallet Snapshot */}
          <div className="p-6 rounded-2xl bg-zinc-900/70 border border-zinc-800 hover:border-zinc-700 transition-all flex flex-col justify-between space-y-4 shadow-lg">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-zinc-300 text-sm font-bold">
                  <Wallet className="w-4 h-4 text-emerald-400" />
                  <span>Edclipse Wallet</span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  Authoritative
                </span>
              </div>

              <div className="pt-1 space-y-1">
                <span className="text-3xl font-black font-mono text-zinc-100">
                  {walletBalanceFormatted}
                </span>
                <p className="text-xs text-zinc-400">
                  Stored balance for 1-click subscription activations and course enrollments.
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between">
              <span className="text-[11px] text-zinc-500 font-mono">USD Balance</span>
              <Link
                href="/wallet"
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-950/40 transition-all flex items-center gap-1.5"
              >
                <span>Manage Wallet</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* 3. Security & Devices Snapshot */}
          <div className="p-6 rounded-2xl bg-zinc-900/70 border border-zinc-800 hover:border-zinc-700 transition-all flex flex-col justify-between space-y-4 shadow-lg">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-zinc-300 text-sm font-bold">
                  <ShieldCheck className="w-4 h-4 text-violet-400" />
                  <span>Security &amp; Devices</span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider ${
                    isMfaEnabled
                      ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                      : "bg-zinc-800 text-zinc-400 border-zinc-700"
                  }`}
                >
                  {isMfaEnabled ? "2FA Active" : "2FA Off"}
                </span>
              </div>

              <div className="pt-1 space-y-1 text-xs text-zinc-400">
                <p>
                  Active Login Sessions:{" "}
                  <strong className="text-zinc-200 font-mono">{activeSessionsCount} device(s)</strong>
                </p>
                <p>
                  Sign-In Policy:{" "}
                  <strong className="text-zinc-200">
                    {devicePolicy === "TWO_DEVICES" ? "Up to Two Devices" : "Single Device"}
                  </strong>
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between">
              <span className="text-[11px] text-zinc-500 font-mono">
                {isMfaEnabled ? "TOTP Protected" : "Standard Auth"}
              </span>
              <Link
                href="/account/security"
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition-colors flex items-center gap-1.5"
              >
                <span>Security Settings</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* 4. Rewards Snapshot */}
          <div className="p-6 rounded-2xl bg-zinc-900/70 border border-zinc-800 hover:border-zinc-700 transition-all flex flex-col justify-between space-y-4 shadow-lg">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-zinc-300 text-sm font-bold">
                  <Award className="w-4 h-4 text-amber-400" />
                  <span>Loyalty &amp; Referrals</span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/10 text-amber-300 border border-amber-500/30">
                  {loyaltyPoints} Pts
                </span>
              </div>

              <div className="pt-1 space-y-1 text-xs text-zinc-400">
                <p>
                  Available Reward Points:{" "}
                  <strong className="text-amber-300 font-mono">{loyaltyPoints} PTS</strong>
                </p>
                <p>
                  Referred Students:{" "}
                  <strong className="text-zinc-200 font-mono">{totalReferrals} invites</strong>
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between">
              <span className="text-[11px] text-zinc-500 font-mono">
                Code: {user?.referralCode || "—"}
              </span>
              <Link
                href="/rewards"
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white shadow-md shadow-amber-950/40 transition-all flex items-center gap-1.5"
              >
                <span>View Rewards</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>

        {/* 5. Active Enrolled Courses */}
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
            <div className="p-8 rounded-xl bg-zinc-950/50 border border-dashed border-zinc-800 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-zinc-600 mx-auto" />
              <p className="text-xs text-zinc-400">
                You are not enrolled in any courses yet.
              </p>
              <Link
                href="/"
                className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-violet-600 hover:bg-violet-500 text-white rounded-lg text-xs font-semibold shadow-md shadow-violet-900/30"
              >
                <span>Browse Catalog</span>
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

        {/* 6. Help & Community Support Section */}
        <div className="p-6 sm:p-8 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-violet-400" />
                <span>Help &amp; Community Support</span>
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Need help with your account, course access, or wallet top-up?
              </p>
            </div>
            <span className="text-[11px] font-mono text-zinc-500">
              {settings.supportOfflineMessage || "Support replies during standard hours"}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Ticket Support */}
            <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800 flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-zinc-200">Support Desk</p>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Open a ticket conversation with staff regarding playback or billing.
                </p>
              </div>
              <Link
                href="/support"
                className="py-2 px-3 text-xs font-semibold text-center text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors inline-block"
              >
                Open Support Desk
              </Link>
            </div>

            {/* Discord */}
            {settings.discordEnabled && settings.discordInviteUrl ? (
              <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800 flex flex-col justify-between space-y-3">
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-zinc-200">Discord Community</p>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Join our student community for technical discussions and updates.
                  </p>
                </div>
                <a
                  href={settings.discordInviteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2 px-3 text-xs font-semibold text-center text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <span>{settings.discordButtonLabel || "Join Official Discord"}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800 flex flex-col justify-between space-y-3">
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-zinc-200">Contact Us</p>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Write to our team for administrative inquiries.
                  </p>
                </div>
                <Link
                  href="/contact"
                  className="py-2 px-3 text-xs font-semibold text-center text-zinc-200 bg-zinc-800 hover:bg-zinc-700 rounded-lg transition-colors inline-block"
                >
                  Contact Form
                </Link>
              </div>
            )}

            {/* Help & FAQ */}
            <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800 flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-zinc-200">Knowledge Base &amp; FAQ</p>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Browse answers to frequently asked questions and troubleshooting guides.
                </p>
              </div>
              <Link
                href="/faq"
                className="py-2 px-3 text-xs font-semibold text-center text-zinc-200 bg-zinc-800 hover:bg-zinc-700 rounded-lg transition-colors inline-block"
              >
                Browse FAQ
              </Link>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
