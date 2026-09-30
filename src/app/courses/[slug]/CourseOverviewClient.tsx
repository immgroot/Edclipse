"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Play,
  Clock,
  Layers,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  PlayCircle,
  Circle,
  ArrowLeft,
  Bookmark,
  Share2,
  Sparkles,
  Paperclip,
  Lock,
  AlertCircle,
  Wallet,
  CreditCard,
} from "lucide-react";
import { CourseData, SessionUser } from "@/lib/types";
import { formatDuration, formatTime } from "@/lib/utils";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Skeleton } from "@/components/ui/Skeleton";
import { PriceBadge } from "@/components/commerce/PriceBadge";
import { formatRegionalPrice, formatMoney } from "@/lib/payments/regional";

function formatTrialDuration(val?: number, unit?: string, daysFallback?: number): string {
  if (val && unit) {
    const u = unit.toUpperCase() === "HOURS" ? (val === 1 ? "Hour" : "Hours") : (val === 1 ? "Day" : "Days");
    return `${val}-${u.replace(/s$/, "")}`;
  }
  const d = daysFallback || 3;
  return `${d}-Day`;
}

export function CourseOverviewClient({
  slug,
  user,
}: {
  slug: string;
  user: SessionUser | null;
}) {
  const [course, setCourse] = useState<CourseData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [enrollError, setEnrollError] = useState("");
  const [enrollSuccess, setEnrollSuccess] = useState("");
  const [walletBalanceMinor, setWalletBalanceMinor] = useState<number | null>(null);
  const [isPurchasingWithWallet, setIsPurchasingWithWallet] = useState(false);
  const [isActivatingTrial, setIsActivatingTrial] = useState(false);

  const handleActivateTrial = async () => {
    if (isActivatingTrial || !course) return;
    setIsActivatingTrial(true);
    setEnrollError("");
    setEnrollSuccess("");

    try {
      const res = await fetch(`/api/courses/${course.slug}/trial`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setEnrollError(data.error || "Failed to activate course trial.");
        setIsActivatingTrial(false);
        return;
      }
      setEnrollSuccess(data.message || "Course free trial activated! Loading course...");
      setTimeout(() => {
        window.location.reload();
      }, 800);
    } catch {
      setEnrollError("Failed to connect to server. Please try again.");
      setIsActivatingTrial(false);
    }
  };

  const handleEnroll = async () => {
    setIsEnrolling(true);
    setEnrollError("");
    setEnrollSuccess("");

    try {
      const res = await fetch(`/api/courses/${slug}/enroll`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setEnrollError(data.error || "Enrollment failed.");
        setIsEnrolling(false);
        return;
      }
      setEnrollSuccess("Enrolled successfully! Loading course...");
      setTimeout(() => {
        window.location.reload();
      }, 800);
    } catch {
      setEnrollError("Failed to connect to server. Please try again.");
      setIsEnrolling(false);
    }
  };

  const handlePurchaseWithWallet = async () => {
    if (isPurchasingWithWallet || !course) return;
    setIsPurchasingWithWallet(true);
    setEnrollError("");
    setEnrollSuccess("");

    try {
      const res = await fetch(`/api/courses/${course.slug}/purchase`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setEnrollError(data.error || "Failed to purchase course with wallet.");
        setIsPurchasingWithWallet(false);
        return;
      }
      setEnrollSuccess(`Successfully purchased "${course.title}"! Loading course...`);
      setTimeout(() => {
        window.location.reload();
      }, 800);
    } catch {
      setEnrollError("Failed to connect to server. Please try again.");
      setIsPurchasingWithWallet(false);
    }
  };

  useEffect(() => {
    async function loadCourse() {
      try {
        const [courseRes, walletRes] = await Promise.all([
          fetch(`/api/courses/${slug}`, { cache: "no-store" }),
          fetch("/api/wallet", { cache: "no-store" }).catch(() => null),
        ]);

        if (!courseRes.ok) {
          setError("Course not found or unavailable.");
          setIsLoading(false);
          return;
        }
        const data = await courseRes.json();
        setCourse(data.course);

        if (walletRes && walletRes.ok) {
          const wData = await walletRes.json();
          if (typeof wData.walletBalanceMinor === "number") {
            setWalletBalanceMinor(wData.walletBalanceMinor);
          }
        }

        // Open all sections by default
        const initialOpen: Record<string, boolean> = {};
        data.course.sections?.forEach((s: any) => {
          initialOpen[s.id] = true;
        });
        setOpenSections(initialOpen);
      } catch {
        setError("Failed to load course details.");
      } finally {
        setIsLoading(false);
      }
    }
    loadCourse();
  }, [slug]);

  const toggleSection = (sectionId: string) => {
    setOpenSections((prev) => ({
      ...prev,
      [sectionId]: !prev[sectionId],
    }));
  };

  const toggleAllSections = (open: boolean) => {
    if (!course?.sections) return;
    const next: Record<string, boolean> = {};
    course.sections.forEach((s) => {
      next[s.id] = open;
    });
    setOpenSections(next);
  };

  if (isLoading) {
    return (
      <div className="space-y-8 animate-pulse">
        <Skeleton className="h-6 w-36" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-4">
            <Skeleton className="h-10 w-3/4" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-8 w-1/2" />
          </div>
          <Skeleton className="h-64 rounded-xl" />
        </div>
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );
  }

  if (error || !course) {
    return (
      <div className="text-center py-20 space-y-4">
        <p className="text-sm text-rose-400">{error || "Course not found"}</p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-medium text-violet-400 hover:text-violet-300"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to My Learning</span>
        </Link>
      </div>
    );
  }

  // Find first lecture or last watched lecture to resume
  const targetLectureId =
    course.lastWatchedLecture?.id ||
    course.sections?.[0]?.lectures?.[0]?.id;

  return (
    <div className="space-y-10 animate-fade-in">
      {/* Back button */}
      <div>
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-zinc-200 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Courses</span>
        </Link>
      </div>

      {/* Course Hero Header Card */}
      <div className="relative overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 sm:p-8 backdrop-blur-md">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          {/* Left Details */}
          <div className="lg:col-span-2 space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              {course.category && (
                <span className="px-2.5 py-0.5 text-xs font-semibold text-violet-300 bg-violet-950/60 border border-violet-800/40 rounded-full">
                  {course.category}
                </span>
              )}
              {course.tags && (
                <span className="text-xs text-zinc-500 font-mono">
                  {course.tags}
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold text-zinc-100 tracking-tight">
              {course.title}
            </h1>

            {course.description && (
              <p className="text-sm sm:text-base text-zinc-300 leading-relaxed max-w-3xl">
                {course.description}
              </p>
            )}

            {/* Metrics */}
            <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-400 pt-2 border-t border-zinc-800/80">
              <span className="font-medium text-zinc-300">
                {course.sections?.length || 0} Sections
              </span>
              <span>•</span>
              <span className="font-medium text-zinc-300">
                {course.totalLectures || 0} Lectures
              </span>
              <span>•</span>
              <span className="font-medium text-zinc-300 flex items-center gap-1 font-mono">
                <Clock className="w-3.5 h-3.5 text-zinc-500" />
                {formatDuration(course.totalDuration || 0)}
              </span>
            </div>

            {/* Progress bar */}
            <div className="space-y-1.5 pt-2 max-w-xl">
              <div className="flex justify-between items-center text-xs text-zinc-400 font-medium">
                <span>Course Progress</span>
                <span className="font-mono text-zinc-200">
                  {course.progressPercentage || 0}% ({course.completedLectures || 0}/
                  {course.totalLectures || 0} completed)
                </span>
              </div>
              <ProgressBar progress={course.progressPercentage || 0} size="md" />
            </div>
          </div>

          {/* Right Card / CTA */}
          <div className="bg-zinc-950 border border-zinc-800/80 rounded-xl overflow-hidden shadow-2xl flex flex-col">
            <div className="relative aspect-video w-full bg-zinc-900 overflow-hidden">
              {course.thumbnailUrl ? (
                <img
                  src={course.thumbnailUrl}
                  alt={course.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-zinc-600">
                  <Layers className="w-12 h-12" />
                </div>
              )}
            </div>

            <div className="p-5 space-y-4">
              {course.isEnrolled ? (
                <>
                  <div className={`flex items-center justify-between text-xs font-semibold px-3 py-1.5 rounded-lg border ${
                    (course as any).isTrialActive
                      ? "text-amber-300 bg-amber-500/10 border-amber-500/20"
                      : "text-emerald-400 bg-emerald-500/10 border-emerald-500/20"
                  }`}>
                    <span className="flex items-center gap-1.5">
                      {(course as any).isTrialActive ? (
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {(course as any).isTrialActive
                          ? `${formatTrialDuration((course as any).trialDurationValue, (course as any).trialDurationUnit, (course as any).trialDurationDays)} Trial Active`
                          : "Enrolled"}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {course.entitlement?.isUnlimited
                        ? "Unlimited Access"
                        : course.entitlement?.expiresAt
                        ? `Valid until ${new Date(course.entitlement.expiresAt).toLocaleDateString()}`
                        : "Active"}
                    </span>
                  </div>

                  {targetLectureId && (
                    <Link
                      href={`/learn/${course.slug}/${targetLectureId}`}
                      className="w-full py-3 px-4 bg-violet-600 hover:bg-violet-500 text-white font-semibold text-sm rounded-xl shadow-lg shadow-violet-600/30 transition-transform active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>
                        {(course.progressPercentage || 0) > 0
                          ? "Continue Course"
                          : "Start Course"}
                      </span>
                    </Link>
                  )}

                  {course.lastWatchedLecture && (
                    <div className="text-center">
                      <span className="text-[11px] text-zinc-500 block">
                        Last accessed:
                      </span>
                      <p className="text-xs font-medium text-zinc-300 truncate mt-0.5">
                        &quot;{course.lastWatchedLecture.title}&quot;
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-3">
                  <div className="p-3 bg-zinc-900/90 border border-zinc-800 rounded-xl space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-zinc-400">Access Duration</span>
                      <span className="text-xs font-semibold text-zinc-200">
                        {course.accessDurationDays || 90} Days
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-zinc-400">Price</span>
                      <PriceBadge
                        priceMinor={course.priceMinor}
                        currency={course.currency}
                        formattedPrice={(course as any).formattedPrice}
                        isEnrolled={course.isEnrolled}
                        isFree={course.priceMinor === 0}
                        size="md"
                      />
                    </div>
                  </div>

                  {enrollError && (
                    <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>{enrollError}</span>
                    </div>
                  )}

                  {enrollSuccess && (
                    <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{enrollSuccess}</span>
                    </div>
                  )}

                  {/* Free Allowance or Free Course Enrollment Button */}
                  {(course.priceMinor === 0 || course.canEnrollFree) && (
                    <button
                      type="button"
                      onClick={handleEnroll}
                      disabled={isEnrolling || isPurchasingWithWallet}
                      className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] disabled:opacity-50 text-white font-semibold text-sm rounded-xl shadow-lg shadow-emerald-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {isEnrolling ? (
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>
                            {course.priceMinor === 0
                              ? "Enroll Free"
                              : "Enroll with Membership Allowance"}
                          </span>
                        </>
                      )}
                    </button>
                  )}

                  {/* OR divider if Free + Trial or Paid */}
                  {(course.priceMinor === 0 || course.canEnrollFree) && ((course as any).trialEligible || (course.priceMinor ?? 0) > 0) && (
                    <div className="relative flex py-1 items-center">
                      <div className="flex-grow border-t border-zinc-800" />
                      <span className="flex-shrink mx-3 text-[10px] uppercase font-mono tracking-wider text-zinc-500">OR</span>
                      <div className="flex-grow border-t border-zinc-800" />
                    </div>
                  )}

                  {/* Dynamic Free Trial Option */}
                  {(course as any).trialEligible && (
                    <>
                      <button
                        type="button"
                        onClick={handleActivateTrial}
                        disabled={isActivatingTrial || isEnrolling || isPurchasingWithWallet}
                        className="w-full py-2.5 px-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 active:scale-[0.98] disabled:opacity-50 text-zinc-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {isActivatingTrial ? (
                          <span className="w-3.5 h-3.5 border-2 border-zinc-950/30 border-t-zinc-950 rounded-full animate-spin" />
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5 text-zinc-950 fill-current" />
                            <span>
                              Start {formatTrialDuration((course as any).trialDurationValue, (course as any).trialDurationUnit, (course as any).trialDurationDays)} Free Trial
                            </span>
                          </>
                        )}
                      </button>

                      {(course.priceMinor ?? 0) > 0 && (
                        <div className="relative flex py-1 items-center">
                          <div className="flex-grow border-t border-zinc-800" />
                          <span className="flex-shrink mx-3 text-[10px] uppercase font-mono tracking-wider text-zinc-500">OR</span>
                          <div className="flex-grow border-t border-zinc-800" />
                        </div>
                      )}
                    </>
                  )}

                  {/* Quick Purchase with Wallet Balance Option */}
                  {(course.priceMinor ?? 0) > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {walletBalanceMinor !== null && walletBalanceMinor >= (course.priceMinor ?? 0) ? (
                        <button
                          type="button"
                          onClick={handlePurchaseWithWallet}
                          disabled={isPurchasingWithWallet || isEnrolling}
                          className="w-full py-2.5 px-3 bg-violet-600 hover:bg-violet-500 active:scale-[0.98] disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {isPurchasingWithWallet ? (
                            <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          ) : (
                            <>
                              <Wallet className="w-3.5 h-3.5 text-white" />
                              <span>
                                Quick Purchase ({(course as any).formattedPrice || formatMoney({ amountMinor: course.priceMinor ?? 0, currency: course.currency })})
                              </span>
                            </>
                          )}
                        </button>
                      ) : !course.canEnrollFree ? (
                        <div className="p-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-center space-y-2">
                          <p className="font-semibold text-zinc-200">Paid Course</p>
                          <p className="text-zinc-400 text-[11px]">
                            Allowance exhausted. Wallet balance:{" "}
                            <span className="font-mono text-amber-400">
                              {formatMoney({ amountMinor: walletBalanceMinor || 0, currency: course.currency, showFree: false })}
                            </span>
                            {walletBalanceMinor !== null && (
                              <span>
                                {" "}
                                (Need{" "}
                                {formatMoney({
                                  amountMinor: Math.max(0, (course.priceMinor || 0) - (walletBalanceMinor || 0)),
                                  currency: course.currency,
                                  showFree: false,
                                })}{" "}
                                more)
                              </span>
                            )}
                          </p>
                          <Link
                            href="/wallet"
                            className="inline-flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <CreditCard className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Top Up Wallet Balance</span>
                          </Link>
                        </div>
                      ) : null}
                    </div>
                  )}

                  {/* Membership & Access Pass Options */}
                  {(course as any).membershipAccessOptions && (course as any).membershipAccessOptions.length > 0 && (
                    <div className="p-3 bg-zinc-900/60 border border-zinc-800/80 rounded-xl space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-zinc-300 flex items-center gap-1.5">
                          <Sparkles className="w-3 h-3 text-violet-400" />
                          <span>Included in Membership Passes</span>
                        </span>
                        <Link href="/subscribe" className="text-[10px] text-violet-400 hover:text-violet-300">
                          All Plans &rarr;
                        </Link>
                      </div>
                      <div className="space-y-1">
                        {(course as any).membershipAccessOptions.slice(0, 3).map((opt: any) => (
                          <div key={opt.id} className="flex items-center justify-between p-1.5 rounded-lg bg-zinc-950/80 border border-zinc-800/80 text-[11px]">
                            <div>
                              <p className="font-semibold text-zinc-200">{opt.name}</p>
                              <p className="text-[9px] text-zinc-500 font-mono">{opt.durationDays} Days</p>
                            </div>
                            <Link
                              href="/subscribe"
                              className="px-2 py-0.5 rounded bg-violet-600/20 hover:bg-violet-600/30 text-violet-300 border border-violet-500/30 text-[10px] font-semibold transition-colors"
                            >
                              {opt.formattedPrice || formatRegionalPrice(opt.priceMinor, opt.currency)}
                            </Link>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Course Curriculum Content Section */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-zinc-100">Course Content</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {course.sections?.length || 0} sections • {course.totalLectures || 0} lectures • {formatDuration(course.totalDuration || 0)} total length
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => toggleAllSections(true)}
              className="text-xs text-zinc-400 hover:text-zinc-200 px-2 py-1"
            >
              Expand all
            </button>
            <span className="text-zinc-700">|</span>
            <button
              onClick={() => toggleAllSections(false)}
              className="text-xs text-zinc-400 hover:text-zinc-200 px-2 py-1"
            >
              Collapse all
            </button>
          </div>
        </div>

        {/* Sections list */}
        {/* Sections list with distinct visual hierarchy */}
        <div className="space-y-4">
          {course.sections?.map((section, sIdx) => {
            const isExpanded = openSections[section.id] !== false;
            const totalSecLectures = section.lectures?.length || 0;
            const completedCount = section.completedLectures || 0;

            return (
              <div
                key={section.id}
                className="bg-zinc-900/70 border border-zinc-800 rounded-xl overflow-hidden shadow-sm transition-all"
              >
                {/* Distinct Section Header Banner */}
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  className="w-full px-5 py-4 bg-zinc-900/90 hover:bg-zinc-850/80 transition-colors flex items-center justify-between text-left group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="p-1 rounded-md bg-zinc-800/80 text-zinc-400 group-hover:text-zinc-200 transition-colors shrink-0">
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono font-bold tracking-wider uppercase text-amber-400/90 bg-amber-950/40 border border-amber-800/30 px-2 py-0.5 rounded">
                          SECTION {sIdx + 1}
                        </span>
                        <h3 className="text-sm sm:text-base font-bold text-zinc-100 truncate group-hover:text-amber-300 transition-colors">
                          {section.title}
                        </h3>
                      </div>

                      {section.description && (
                        <p className="text-xs text-zinc-400 line-clamp-1">
                          {section.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-zinc-400 font-mono shrink-0 pl-2">
                    <span className="hidden sm:inline bg-zinc-800/60 px-2 py-1 rounded text-zinc-300">
                      {completedCount}/{totalSecLectures} completed
                    </span>
                    <span className="text-zinc-500">•</span>
                    <span>{formatDuration(section.totalDuration || 0)}</span>
                  </div>
                </button>

                {/* Section Lectures (indented child items) */}
                {isExpanded && (
                  <div className="border-t border-zinc-800/80 bg-zinc-950/60 p-2 sm:p-3 space-y-1.5">
                    {section.lectures.map((lecture, lIdx) => {
                      const isDone = lecture.progress?.completed;
                      const hasStarted = (lecture.progress?.currentPosition || 0) > 0;
                      const attCount = lecture.attachments?.length || 0;

                      if (!course.isEnrolled) {
                        return (
                          <div
                            key={lecture.id}
                            className="flex items-center justify-between px-3.5 py-3 rounded-lg bg-zinc-900/20 border border-zinc-850/40 opacity-75 select-none"
                          >
                            <div className="flex items-center gap-3 min-w-0 pr-4">
                              <span className="text-[11px] font-mono text-zinc-600 w-5 shrink-0">
                                {lIdx + 1}.
                              </span>
                              <div className="shrink-0 text-zinc-600">
                                <Lock className="w-3.5 h-3.5" />
                              </div>
                              <span className="text-xs sm:text-sm font-medium text-zinc-400 truncate">
                                {lecture.title}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 text-xs text-zinc-600 font-mono shrink-0">
                              <span className="text-[10px] bg-zinc-800/40 px-2 py-0.5 rounded text-zinc-500">
                                Locked
                              </span>
                              <span>{formatTime(lecture.duration)}</span>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <Link
                          key={lecture.id}
                          href={`/learn/${course.slug}/${lecture.id}`}
                          className="flex items-center justify-between px-3.5 py-3 rounded-lg bg-zinc-900/40 hover:bg-zinc-850/80 border border-zinc-850/60 hover:border-zinc-700/80 transition-all group"
                        >
                          <div className="flex items-center gap-3 min-w-0 pr-4">
                            <span className="text-[11px] font-mono text-zinc-500 w-5 shrink-0">
                              {lIdx + 1}.
                            </span>

                            {/* Status Icon */}
                            <div className="shrink-0">
                              {isDone ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                              ) : hasStarted ? (
                                <PlayCircle className="w-4 h-4 text-violet-400" />
                              ) : (
                                <Circle className="w-4 h-4 text-zinc-600 group-hover:text-zinc-400 transition-colors" />
                              )}
                            </div>

                            <span
                              className={`text-xs sm:text-sm font-medium transition-colors truncate ${
                                isDone
                                  ? "text-zinc-400"
                                  : "text-zinc-200 group-hover:text-white"
                              }`}
                            >
                              {lecture.title}
                            </span>

                            {attCount > 0 && (
                              <span
                                className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800/80 text-zinc-400 border border-zinc-700/50 shrink-0"
                                title={`${attCount} study attachments`}
                              >
                                <Paperclip className="w-2.5 h-2.5" />
                                <span>{attCount}</span>
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-4 text-xs text-zinc-500 font-mono shrink-0">
                            {lecture.isBookmarked && (
                              <Bookmark className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                            )}
                            <span>{formatTime(lecture.duration)}</span>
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
      </section>
    </div>
  );
}
