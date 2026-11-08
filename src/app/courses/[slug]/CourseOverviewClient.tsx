"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
  Star,
  MessageSquare,
  Send,
  Check,
  ArrowRight,
} from "lucide-react";
import { CourseData, SessionUser } from "@/lib/types";
import { formatDuration, formatTime } from "@/lib/utils";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Skeleton } from "@/components/ui/Skeleton";
import { PriceBadge } from "@/components/commerce/PriceBadge";
import { HorizonESymbol } from "@/components/brand/EdclipseLogo";
import { formatRegionalPrice, formatMoney } from "@/lib/payments/regional";
import { ConfirmModal } from "@/components/commerce/ConfirmModal";
import { CheckoutModal } from "@/components/commerce/CheckoutModal";
import { getTierPresentation } from "@/lib/tier-presentation";
import { emitPlatformStateSync } from "@/lib/state-sync";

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
  const router = useRouter();
  const [course, setCourse] = useState<CourseData | null>(null);
  const [selectedCurrency, setSelectedCurrency] = useState<"USD" | "PKR" | "INR">("USD");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [enrollError, setEnrollError] = useState("");
  const [enrollSuccess, setEnrollSuccess] = useState("");
  const [walletBalanceMinor, setWalletBalanceMinor] = useState<number | null>(null);
  const [isPurchasingWithWallet, setIsPurchasingWithWallet] = useState(false);
  const [isActivatingTrial, setIsActivatingTrial] = useState(false);

  // 5.0 Commerce & Allowance Confirmation Safeguards
  const [isPurchaseModalOpen, setIsPurchaseModalOpen] = useState(false);
  const [isAllowanceModalOpen, setIsAllowanceModalOpen] = useState(false);
  const [isTrialModalOpen, setIsTrialModalOpen] = useState(false);
  const [isRevalidatingQuote, setIsRevalidatingQuote] = useState(false);
  const [resumableCourseCheckout, setResumableCourseCheckout] = useState(false);

  // Reviews & Verification State
  const [reviewsData, setReviewsData] = useState<{
    totalReviews: number;
    averageRating: number;
    ratingDistribution: Record<number, number>;
    reviews: any[];
    canReview: boolean;
    userReview: any;
  } | null>(null);
  const [reviewsLoading, setReviewsLoading] = useState(true);

  // Review Form state
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewContent, setReviewContent] = useState("");
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviewMsg, setReviewMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadReviews = async () => {
    try {
      setReviewsLoading(true);
      const res = await fetch(`/api/courses/${slug}/reviews`);
      if (res.ok) {
        const data = await res.json();
        setReviewsData(data);
        if (data.userReview) {
          setReviewRating(data.userReview.rating || 5);
          setReviewTitle(data.userReview.title || "");
          setReviewContent(data.userReview.content || "");
        }
      }
    } catch {
      //
    } finally {
      setReviewsLoading(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewContent.trim() || isSubmittingReview) return;
    setIsSubmittingReview(true);
    setReviewMsg(null);

    try {
      const res = await fetch(`/api/courses/${slug}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating: reviewRating,
          title: reviewTitle.trim() || undefined,
          content: reviewContent.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setReviewMsg({ type: "error", text: data.error || "Failed to submit review." });
        return;
      }
      setReviewMsg({ type: "success", text: "Your verified review has been published!" });
      loadReviews();
    } catch {
      setReviewMsg({ type: "error", text: "Network error submitting review." });
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const executeActivateTrial = async () => {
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
        setIsTrialModalOpen(false);
        return;
      }
      setIsTrialModalOpen(false);
      setEnrollSuccess(data.message || "Course free trial activated! Loading course...");
      emitPlatformStateSync("TRIAL_ACTIVATED", { courseSlug: slug });
      setTimeout(() => {
        window.location.reload();
      }, 800);
    } catch {
      setEnrollError("Failed to connect to server. Please try again.");
      setIsActivatingTrial(false);
      setIsTrialModalOpen(false);
    }
  };

  const executeEnroll = async (action?: "enroll_free" | "enroll_membership" | "redeem_allowance") => {
    setIsEnrolling(true);
    setEnrollError("");
    setEnrollSuccess("");

    try {
      const res = await fetch(`/api/courses/${slug}/enroll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEnrollError(data.error || "Enrollment failed.");
        setIsEnrolling(false);
        setIsAllowanceModalOpen(false);
        return;
      }
      setIsAllowanceModalOpen(false);
      setEnrollSuccess(data.message || "Enrolled successfully! Loading course...");
      if (action === "redeem_allowance") {
        emitPlatformStateSync("ALLOWANCE_REDEEMED", { courseSlug: slug });
      } else {
        emitPlatformStateSync("COURSE_ENROLLED", { courseSlug: slug });
      }
      setTimeout(() => {
        window.location.reload();
      }, 800);
    } catch {
      setEnrollError("Failed to connect to server. Please try again.");
      setIsEnrolling(false);
      setIsAllowanceModalOpen(false);
    }
  };

  const handleEnroll = (action?: "enroll_free" | "enroll_membership" | "redeem_allowance") => {
    if (!user) {
      router.push(`/login?from=${encodeURIComponent(`/courses/${slug}`)}`);
      return;
    }
    if (action === "redeem_allowance") {
      setIsAllowanceModalOpen(true);
    } else {
      executeEnroll(action);
    }
  };

  const executePurchaseWithWallet = async () => {
    if (isPurchasingWithWallet || !course) return;
    setIsPurchasingWithWallet(true);
    setIsRevalidatingQuote(true);
    setEnrollError("");
    setEnrollSuccess("");

    try {
      // 5.0 Stale Quote Re-validation: verify price hasn't shifted
      const quoteRes = await fetch(`/api/courses/${course.slug}`, { cache: "no-store" });
      if (quoteRes.ok) {
        const quoteData = await quoteRes.json();
        const latestPrice = quoteData.course?.priceMinor;
        if (latestPrice !== undefined && latestPrice !== course.priceMinor) {
          setCourse(quoteData.course);
          setEnrollError("Course pricing has updated since this page was loaded. Please review the updated price and confirm again.");
          setIsPurchasingWithWallet(false);
          setIsRevalidatingQuote(false);
          setIsPurchaseModalOpen(false);
          return;
        }
      }
      setIsRevalidatingQuote(false);

      const res = await fetch(`/api/courses/${course.slug}/purchase`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setEnrollError(data.error || "Failed to purchase course with wallet.");
        setIsPurchasingWithWallet(false);
        setIsPurchaseModalOpen(false);
        return;
      }
      setIsPurchaseModalOpen(false);
      setEnrollSuccess(`Successfully purchased "${course.title}"! Loading course...`);
      emitPlatformStateSync("COURSE_PURCHASED", { courseSlug: course.slug });
      setTimeout(() => {
        window.location.reload();
      }, 800);
    } catch {
      setEnrollError("Failed to connect to server. Please try again.");
      setIsPurchasingWithWallet(false);
      setIsRevalidatingQuote(false);
      setIsPurchaseModalOpen(false);
    }
  };

  const fetchCourseDetails = async () => {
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
      const resolvedCurr = String(
        data.course?.selectedCurrency || data.course?.currency || "USD"
      ).toUpperCase();
      if (resolvedCurr === "USD" || resolvedCurr === "PKR" || resolvedCurr === "INR") {
        setSelectedCurrency(resolvedCurr);
      }

      if (walletRes && walletRes.ok) {
        const wData = await walletRes.json();
        const bal = typeof wData.walletBalanceMinor === "number" ? wData.walletBalanceMinor : null;
        setWalletBalanceMinor(bal);

        if (typeof window !== "undefined" && bal !== null && data.course) {
          try {
            const raw = sessionStorage.getItem("edclipse_pending_checkout");
            if (raw) {
              const parsed = JSON.parse(raw);
              if (
                parsed &&
                parsed.item &&
                parsed.item.purpose === "COURSE_PURCHASE" &&
                (parsed.item.courseSlug === slug || parsed.item.courseId === data.course.id) &&
                bal >= (data.course.priceMinor ?? 0)
              ) {
                setResumableCourseCheckout(true);
              }
            }
          } catch {
            // ignore
          }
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
  };

  useEffect(() => {
    fetchCourseDetails();
    loadReviews();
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
    <div className="space-y-8 animate-fade-in text-stone-900 dark:text-zinc-100">
      {/* Back button */}
      <div>
        <Link
          href="/courses"
          className="inline-flex items-center gap-2 text-xs font-semibold text-stone-500 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-200 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Catalog</span>
        </Link>
      </div>

      {/* Funded Wallet Interrupted Course Checkout Recovery Prompt */}
      {resumableCourseCheckout && course && (
        <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-500/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xl shadow-emerald-950/10 animate-fade-in">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-400 font-bold text-xs sm:text-sm">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Wallet Funded! Ready to Complete "{course.title}"</span>
            </div>
            <p className="text-xs text-stone-600 dark:text-zinc-300 leading-relaxed">
              Your wallet balance is sufficient to complete your course purchase. Payment will only proceed after your explicit confirmation.
            </p>
          </div>
          <div className="flex items-center gap-2.5 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => setIsPurchaseModalOpen(true)}
              className="px-4 py-2 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-600/30 transition-all cursor-pointer w-full sm:w-auto"
            >
              <span>Review &amp; Buy Course</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") {
                  sessionStorage.removeItem("edclipse_pending_checkout");
                }
                setResumableCourseCheckout(false);
              }}
              className="p-2 rounded-xl text-stone-500 hover:text-stone-700 dark:text-zinc-400 dark:hover:text-zinc-200 hover:bg-stone-200/50 dark:hover:bg-zinc-800 text-xs transition-colors cursor-pointer"
              title="Dismiss"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Course Hero Header Card */}
      <div className="relative overflow-hidden rounded-2xl border border-stone-200 dark:border-[#272732] bg-white dark:bg-[#12121a] p-6 sm:p-8 shadow-xs">
        <div className="space-y-4 max-w-4xl">
          <div className="flex flex-wrap items-center gap-2">
            {course.category && (
              <span className="px-3 py-1 text-xs font-bold text-violet-800 dark:text-violet-300 bg-violet-100 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800/40 rounded-full font-mono">
                {course.category}
              </span>
            )}
            <span className="px-3 py-1 text-xs font-bold text-violet-800 dark:text-violet-300 bg-violet-100 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800/40 rounded-full font-mono uppercase">
              {(course as any).accessMode === "CREDIT_ONLY"
                ? "1-CREDIT ONLY"
                : (course as any).accessMode === "FREE" || course.priceMinor === 0 || (course as any).isFree
                ? "FREE ACCESS"
                : (course as any).accessMode === "PAID"
                ? "CASH ONLY"
                : "PAID_OR_CREDITS MODE (SYSTEM 1)"}
            </span>
            {course.tags && (
              <span className="text-xs text-stone-500 dark:text-zinc-500 font-mono">
                {course.tags}
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-stone-900 dark:text-zinc-100 tracking-tight leading-tight">
            {course.title}
          </h1>

          {course.description && (
            <p className="text-sm sm:text-base text-stone-600 dark:text-zinc-300 leading-relaxed">
              {course.description}
            </p>
          )}

          {/* Metrics */}
          <div className="flex flex-wrap items-center gap-4 text-xs text-stone-500 dark:text-zinc-400 pt-3 border-t border-stone-100 dark:border-zinc-800">
            <span className="font-semibold text-stone-800 dark:text-zinc-300">
              {course.sections?.length || 0} Sections
            </span>
            <span>•</span>
            <span className="font-semibold text-stone-800 dark:text-zinc-300">
              {course.totalLectures || 0} Lectures
            </span>
            <span>•</span>
            <span className="font-semibold text-stone-800 dark:text-zinc-300 flex items-center gap-1 font-mono">
              <Clock className="w-3.5 h-3.5 text-stone-400 dark:text-zinc-500" />
              {formatDuration(course.totalDuration || 0)}
            </span>
            {reviewsData && reviewsData.totalReviews > 0 && (
              <>
                <span>•</span>
                <span className="flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400 font-mono">
                  <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                  {reviewsData.averageRating.toFixed(1)} ({reviewsData.totalReviews} ratings)
                </span>
              </>
            )}
          </div>

          {/* Progress bar if enrolled */}
          {course.isEnrolled && (
            <div className="space-y-1.5 pt-2 max-w-xl">
              <div className="flex justify-between items-center text-xs text-stone-600 dark:text-zinc-400 font-medium">
                <span>Course Progress</span>
                <span className="font-mono text-stone-900 dark:text-zinc-200 font-bold">
                  {course.progressPercentage || 0}% ({course.completedLectures || 0}/
                  {course.totalLectures || 0} completed)
                </span>
              </div>
              <ProgressBar progress={course.progressPercentage || 0} size="md" />
            </div>
          )}
        </div>
      </div>

      {/* Main 2-Column Content Layout (Desktop 2:1, Mobile Stacked) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        {/* Left Column (2 cols on lg): Competencies, Curriculum Accordion, Verified Reviews */}
        <div className="lg:col-span-2 space-y-8">
          {/* Competencies & Learning Outcomes Card */}
          <div className="p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] space-y-4 shadow-xs">
            <h3 className="text-base font-bold text-stone-900 dark:text-zinc-100">
              Curriculum Competencies &amp; Lab Outcomes
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-stone-700 dark:text-zinc-300">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>Hands-on lab environments &amp; real-world engineering exercises</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>Production-grade architectures, configuration scripts, and tools</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>Self-paced HD video streaming powered by global CDN</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>Downloadable lecture resources, cheatsheets, and project notes</span>
              </div>
            </div>
          </div>

          {/* Course Curriculum Content Section (Accessible Accordion) */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-stone-900 dark:text-zinc-100">Course Content</h2>
                <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5">
                  {course.sections?.length || 0} sections • {course.totalLectures || 0} lectures • {formatDuration(course.totalDuration || 0)} total length
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleAllSections(true)}
                  className="text-xs font-semibold text-stone-600 dark:text-zinc-400 hover:text-violet-700 dark:hover:text-violet-400 px-2 py-1 transition-colors cursor-pointer"
                >
                  Expand all
                </button>
                <span className="text-stone-300 dark:text-zinc-700">|</span>
                <button
                  type="button"
                  onClick={() => toggleAllSections(false)}
                  className="text-xs font-semibold text-stone-600 dark:text-zinc-400 hover:text-violet-700 dark:hover:text-violet-400 px-2 py-1 transition-colors cursor-pointer"
                >
                  Collapse all
                </button>
              </div>
            </div>

            {/* Sections list with distinct visual hierarchy and accessible accordion semantics */}
            <div className="space-y-4">
              {course.sections?.map((section, sIdx) => {
                const isExpanded = openSections[section.id] !== false;
                const totalSecLectures = section.lectures?.length || 0;
                const completedCount = section.completedLectures || 0;

                return (
                  <div
                    key={section.id}
                    className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl overflow-hidden shadow-xs transition-all"
                  >
                    {/* Accessible Section Header Button */}
                    <button
                      type="button"
                      id={`section-header-${section.id}`}
                      aria-expanded={isExpanded}
                      aria-controls={`section-lectures-${section.id}`}
                      onClick={() => toggleSection(section.id)}
                      className="w-full px-5 py-4 bg-stone-50/70 hover:bg-stone-100/80 dark:bg-[#181824]/90 dark:hover:bg-[#1e1e2d] transition-colors flex items-center justify-between text-left group cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="p-1 rounded-md bg-stone-200/70 dark:bg-zinc-800/80 text-stone-600 dark:text-zinc-400 group-hover:text-stone-900 dark:group-hover:text-zinc-200 transition-colors shrink-0">
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </div>

                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-mono font-bold tracking-wider uppercase text-violet-700 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/30 px-2 py-0.5 rounded">
                              SECTION {sIdx + 1}
                            </span>
                            <h3 className="text-sm sm:text-base font-bold text-stone-900 dark:text-zinc-100 truncate group-hover:text-violet-700 dark:group-hover:text-violet-300 transition-colors">
                              {section.title}
                            </h3>
                          </div>

                          {section.description && (
                            <p className="text-xs text-stone-500 dark:text-zinc-400 line-clamp-1">
                              {section.description}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 text-xs text-stone-500 dark:text-zinc-400 font-mono shrink-0 pl-2">
                        <span className="hidden sm:inline bg-stone-200/60 dark:bg-zinc-800/60 px-2 py-1 rounded text-stone-700 dark:text-zinc-300 font-medium">
                          {completedCount}/{totalSecLectures} completed
                        </span>
                        <span className="text-stone-300 dark:text-zinc-600">•</span>
                        <span>{formatDuration(section.totalDuration || 0)}</span>
                      </div>
                    </button>

                    {/* Section Lectures Container */}
                    {isExpanded && (
                      <div
                        id={`section-lectures-${section.id}`}
                        role="region"
                        aria-labelledby={`section-header-${section.id}`}
                        className="border-t border-stone-200 dark:border-zinc-800/80 bg-stone-50/30 dark:bg-zinc-950/60 p-2 sm:p-3 space-y-1.5"
                      >
                        {section.lectures.map((lecture, lIdx) => {
                          const isDone = lecture.progress?.completed;
                          const hasStarted = (lecture.progress?.currentPosition || 0) > 0;
                          const attCount = lecture.attachments?.length || 0;
                          const isPreviewLecture = Boolean(lecture.isPreview || (lecture as any).isFreePreview || (lecture as any).preview);

                          if (!course.isEnrolled) {
                            if (isPreviewLecture) {
                              return (
                                <Link
                                  key={lecture.id}
                                  href={`/learn/${course.slug}/${lecture.id}`}
                                  className="flex items-center justify-between px-3.5 py-3 rounded-xl bg-violet-50/50 hover:bg-violet-100/60 dark:bg-violet-950/20 dark:hover:bg-violet-950/40 border border-violet-200 dark:border-violet-800/40 transition-colors group cursor-pointer"
                                >
                                  <div className="flex items-center gap-3 min-w-0 pr-4">
                                    <span className="text-[11px] font-mono text-stone-500 dark:text-zinc-400 w-5 shrink-0">
                                      {lIdx + 1}.
                                    </span>
                                    <div className="shrink-0 text-violet-700 dark:text-violet-400 group-hover:scale-110 transition-transform">
                                      <PlayCircle className="w-4 h-4" />
                                    </div>
                                    <span className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-zinc-100 group-hover:text-violet-700 dark:group-hover:text-violet-300 truncate">
                                      {lecture.title}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2.5 font-mono text-xs shrink-0">
                                    <span className="px-2 py-0.5 rounded text-[10px] font-bold font-mono bg-violet-100 dark:bg-violet-950 text-violet-800 dark:text-violet-300 border border-violet-200 dark:border-violet-700/60">
                                      FREE PREVIEW
                                    </span>
                                    <span className="text-stone-500 dark:text-zinc-400">{formatTime(lecture.duration)}</span>
                                  </div>
                                </Link>
                              );
                            }

                            return (
                              <div
                                key={lecture.id}
                                className="flex items-center justify-between px-3.5 py-3 rounded-xl bg-stone-100/40 dark:bg-zinc-900/20 border border-stone-200/50 dark:border-zinc-850/40 opacity-70 select-none"
                              >
                                <div className="flex items-center gap-3 min-w-0 pr-4">
                                  <span className="text-[11px] font-mono text-stone-400 dark:text-zinc-600 w-5 shrink-0">
                                    {lIdx + 1}.
                                  </span>
                                  <div className="shrink-0 text-stone-400 dark:text-zinc-600">
                                    <Lock className="w-3.5 h-3.5" />
                                  </div>
                                  <span className="text-xs sm:text-sm font-medium text-stone-600 dark:text-zinc-400 truncate">
                                    {lecture.title}
                                  </span>
                                </div>
                                <div className="flex items-center gap-3 text-xs text-stone-400 dark:text-zinc-600 font-mono shrink-0">
                                  <span className="text-[10px] bg-stone-200/50 dark:bg-zinc-800/40 px-2 py-0.5 rounded text-stone-500 dark:text-zinc-500 font-medium">
                                    Locked
                                  </span>
                                  <span>{formatTime(lecture.duration)}</span>
                                </div>
                              </div>
                            );
                          }

                          // Enrolled Learner Lecture Row
                          return (
                            <Link
                              key={lecture.id}
                              href={`/learn/${course.slug}/${lecture.id}`}
                              className="flex items-center justify-between px-3.5 py-3 rounded-xl bg-white dark:bg-zinc-900/40 hover:bg-stone-100 dark:hover:bg-zinc-850/80 border border-stone-200 dark:border-zinc-850/60 hover:border-violet-300 dark:hover:border-zinc-700/80 transition-all group cursor-pointer"
                            >
                              <div className="flex items-center gap-3 min-w-0 pr-4">
                                <span className="text-[11px] font-mono text-stone-500 dark:text-zinc-500 w-5 shrink-0">
                                  {lIdx + 1}.
                                </span>

                                {/* Status Icon */}
                                <div className="shrink-0">
                                  {isDone ? (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                                  ) : hasStarted ? (
                                    <PlayCircle className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                                  ) : (
                                    <Circle className="w-4 h-4 text-stone-400 dark:text-zinc-600 group-hover:text-stone-600 dark:group-hover:text-zinc-400 transition-colors" />
                                  )}
                                </div>

                                <span
                                  className={`text-xs sm:text-sm font-medium transition-colors truncate ${
                                    isDone
                                      ? "text-stone-500 dark:text-zinc-400"
                                      : "text-stone-900 dark:text-zinc-200 group-hover:text-violet-700 dark:group-hover:text-white"
                                  }`}
                                >
                                  {lecture.title}
                                </span>

                                {attCount > 0 && (
                                  <span
                                    className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-stone-100 dark:bg-zinc-800/80 text-stone-600 dark:text-zinc-400 border border-stone-200 dark:border-zinc-700/50 shrink-0"
                                    title={`${attCount} study attachments`}
                                  >
                                    <Paperclip className="w-2.5 h-2.5" />
                                    <span>{attCount}</span>
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-4 text-xs text-stone-500 dark:text-zinc-500 font-mono shrink-0">
                                {lecture.isBookmarked && (
                                  <Bookmark className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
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

          {/* Student Reviews & Verified Ratings Section */}
          <section className="space-y-6 pt-4 border-t border-stone-200 dark:border-zinc-800/80">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-amber-600 dark:text-amber-400 font-bold">
                  <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                  <span>Verified Student Feedback</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-stone-900 dark:text-white mt-1">
                  Student Reviews &amp; Ratings
                </h2>
                <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5">
                  Authentic reviews submitted by verified course purchasers and active enrolled learners.
                </p>
              </div>
            </div>

            {reviewsLoading ? (
              <div className="h-40 rounded-2xl bg-stone-100 dark:bg-zinc-900/40 border border-stone-200 dark:border-zinc-800 animate-pulse" />
            ) : (
              <div className="space-y-8">
                {/* Reviews Summary Stats */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 p-6 rounded-2xl bg-white dark:bg-zinc-900/60 border border-stone-200 dark:border-zinc-800 shadow-xs">
                  {/* Overall Score */}
                  <div className="flex flex-col items-center justify-center text-center p-4 border-b md:border-b-0 md:border-r border-stone-200 dark:border-zinc-800/80 space-y-2">
                    <span className="text-5xl font-black font-mono text-stone-900 dark:text-white">
                      {reviewsData && reviewsData.totalReviews > 0
                        ? reviewsData.averageRating.toFixed(1)
                        : "0.0"}
                    </span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          className={`w-4 h-4 ${
                            reviewsData && reviewsData.totalReviews > 0 && star <= Math.round(reviewsData.averageRating)
                              ? "text-amber-400 fill-amber-400"
                              : "text-stone-300 dark:text-zinc-600"
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-xs text-stone-500 dark:text-zinc-400 font-mono">
                      {reviewsData && reviewsData.totalReviews > 0
                        ? `Course Rating • ${reviewsData.totalReviews} Rating${reviewsData.totalReviews === 1 ? "" : "s"}`
                        : "No ratings yet"}
                    </span>
                  </div>

                  {/* Star Distribution Bars */}
                  <div className="md:col-span-2 space-y-2 justify-center flex flex-col px-2">
                    {[5, 4, 3, 2, 1].map((stars) => {
                      const count = reviewsData?.ratingDistribution?.[stars] || 0;
                      const total = reviewsData?.totalReviews || 0;
                      const pct = total > 0 ? Math.round((count / total) * 100) : 0;

                      return (
                        <div key={stars} className="flex items-center gap-3 text-xs">
                          <div className="flex items-center gap-1 w-12 text-stone-600 dark:text-zinc-400 font-mono shrink-0">
                            <span>{stars}</span>
                            <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                          </div>
                          <div className="flex-1 h-2 rounded-full bg-stone-100 dark:bg-zinc-800 overflow-hidden">
                            <div
                              className="h-full bg-amber-400 rounded-full transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-10 text-right font-mono text-stone-500 dark:text-zinc-500 text-[11px] shrink-0">
                            {`${pct}%`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Submit / Edit Review Card */}
                {reviewsData?.canReview && (
                  <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900/80 border border-stone-200 dark:border-zinc-800 space-y-4 shadow-xs">
                    <div className="flex items-center justify-between pb-3 border-b border-stone-200 dark:border-zinc-800">
                      <h3 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
                        <MessageSquare className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                        <span>{reviewsData.userReview ? "Update Your Verified Review" : "Write a Verified Review"}</span>
                      </h3>
                      <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-500/20 font-bold">
                        Eligible Learner
                      </span>
                    </div>

                    <form onSubmit={handleSubmitReview} className="space-y-4 text-xs">
                      {reviewMsg && (
                        <div
                          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                            reviewMsg.type === "success"
                              ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300"
                              : "bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-300"
                          }`}
                        >
                          <Check className="w-4 h-4 shrink-0" />
                          <span>{reviewMsg.text}</span>
                        </div>
                      )}

                      <div>
                        <label className="block text-stone-700 dark:text-zinc-300 font-semibold mb-1.5">Rating (1 to 5 Stars)</label>
                        <div className="flex items-center gap-1.5">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setReviewRating(star)}
                              className="p-1 text-stone-300 dark:text-zinc-500 hover:text-amber-400 transition-colors cursor-pointer"
                            >
                              <Star
                                className={`w-6 h-6 ${
                                  star <= reviewRating
                                    ? "text-amber-400 fill-amber-400"
                                    : "text-stone-300 dark:text-zinc-700 hover:text-amber-400"
                                }`}
                              />
                            </button>
                          ))}
                          <span className="ml-2 font-mono text-xs text-stone-600 dark:text-zinc-400 font-bold">
                            {reviewRating} of 5 Stars
                          </span>
                        </div>
                      </div>

                      <div>
                        <label className="block text-stone-700 dark:text-zinc-300 font-semibold mb-1">Headline / Title (Optional)</label>
                        <input
                          type="text"
                          value={reviewTitle}
                          onChange={(e) => setReviewTitle(e.target.value)}
                          placeholder="e.g. Excellent hands-on coverage of realistic exploit chains!"
                          className="w-full bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 rounded-xl px-3.5 py-2 text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-violet-600"
                        />
                      </div>

                      <div>
                        <label className="block text-stone-700 dark:text-zinc-300 font-semibold mb-1">
                          Your Review * <span className="text-stone-400 dark:text-zinc-500 font-normal">(Minimum 10 characters)</span>
                        </label>
                        <textarea
                          required
                          rows={3}
                          value={reviewContent}
                          onChange={(e) => setReviewContent(e.target.value)}
                          placeholder="Share what you liked, key learnings, and advice for other students..."
                          className="w-full bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 rounded-xl px-3.5 py-2 text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-violet-600 leading-relaxed resize-none"
                        />
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={isSubmittingReview || reviewContent.trim().length < 10}
                          className="px-5 py-2 bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 dark:hover:bg-violet-500 disabled:opacity-40 text-white font-bold rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{isSubmittingReview ? "Submitting..." : reviewsData.userReview ? "Update Review" : "Publish Review"}</span>
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* Reviews List */}
                <div className="space-y-4">
                  <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-200">
                    All Verified Reviews ({reviewsData?.reviews?.length || 0})
                  </h3>

                  {(!reviewsData?.reviews || reviewsData.reviews.length === 0) ? (
                    <div className="p-8 rounded-2xl bg-white dark:bg-zinc-900/40 border border-stone-200 dark:border-zinc-800 text-center space-y-2 shadow-xs">
                      <Star className="w-8 h-8 text-stone-300 dark:text-zinc-700 mx-auto" />
                      <p className="text-xs text-stone-600 dark:text-zinc-400 font-medium">No student reviews published yet.</p>
                      <p className="text-[11px] text-stone-400 dark:text-zinc-600">Be the first enrolled student to review this curriculum track.</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {reviewsData.reviews.map((rev) => (
                        <div
                          key={rev.id}
                          className="p-5 rounded-2xl bg-white dark:bg-zinc-900/60 border border-stone-200 dark:border-zinc-800/80 space-y-3 shadow-xs"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-violet-100 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800/60 flex items-center justify-center font-bold text-xs text-violet-800 dark:text-violet-300">
                                {(rev.user?.name || "Student").charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <span className="font-semibold text-stone-900 dark:text-zinc-200 text-xs block">
                                  {rev.user?.name || "Verified Student"}
                                </span>
                                <div className="flex items-center gap-1.5 text-[10px] text-stone-500 dark:text-zinc-500">
                                  <span>{new Date(rev.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
                                </div>
                              </div>
                            </div>

                            {/* Verified Badges */}
                            <div className="flex items-center gap-2">
                              <div className="flex items-center gap-0.5">
                                {[1, 2, 3, 4, 5].map((star) => (
                                  <Star
                                    key={star}
                                    className={`w-3.5 h-3.5 ${
                                      star <= rev.rating
                                        ? "text-amber-400 fill-amber-400"
                                        : "text-stone-300 dark:text-zinc-700"
                                    }`}
                                  />
                                ))}
                              </div>

                              {rev.verificationType === "VERIFIED_PURCHASE" ? (
                                <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
                                  ✓ Verified Purchase
                                </span>
                              ) : rev.verificationType === "VERIFIED_LEARNER" ? (
                                <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-violet-50 dark:bg-violet-500/10 text-violet-800 dark:text-violet-400 border border-violet-200 dark:border-violet-500/30">
                                  ✓ Verified Learner
                                </span>
                              ) : null}
                            </div>
                          </div>

                          {rev.title && (
                            <h4 className="text-xs font-bold text-stone-900 dark:text-zinc-100">{rev.title}</h4>
                          )}

                          <p className="text-xs text-stone-600 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap">
                            {rev.content}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right Column (1 Col on lg, sticky on desktop): Pricing & Enrollment Card */}
        <div className="space-y-6 lg:sticky lg:top-24 order-first lg:order-none">
          <div className="bg-white dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800/80 rounded-2xl overflow-hidden shadow-xl flex flex-col">
            <div className="relative aspect-video w-full bg-stone-100 dark:bg-zinc-900 overflow-hidden">
              {course.thumbnailUrl ? (
                <img
                  src={course.thumbnailUrl}
                  alt={course.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-violet-950/20 via-stone-900 to-zinc-950 text-violet-400">
                  <HorizonESymbol size={42} theme="auto" />
                  <span className="text-[10px] font-mono font-bold tracking-widest text-violet-300 uppercase mt-1">EDCLIPSE ACADEMY</span>
                </div>
              )}
              {!course.isEnrolled && (
                <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-black/80 text-white">Preview Free Lecture</span>
              )}
            </div>

            <div className="p-5 space-y-4">
              {course.isEnrolled ? (
                <>
                  <div className={`flex items-center justify-between text-xs font-semibold px-3 py-1.5 rounded-lg border ${
                    (course as any).isTrialActive || (course as any).accessSource === "TRIAL"
                      ? "text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/20"
                      : "text-emerald-800 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20"
                  }`}>
                    <span className="flex items-center gap-1.5">
                      {(course as any).isTrialActive || (course as any).accessSource === "TRIAL" ? (
                        <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {(course as any).isTrialActive || (course as any).accessSource === "TRIAL"
                          ? `${formatTrialDuration((course as any).trialDurationValue, (course as any).trialDurationUnit, (course as any).trialDurationDays)} Trial Active`
                          : (course as any).accessSource === "FREE" || course.entitlement?.enrollmentType === "FREE_COURSE"
                          ? "Free Course Access"
                          : (course as any).accessSource === "PURCHASE" || course.entitlement?.enrollmentType === "PAID"
                          ? "Purchased Course"
                          : (course as any).accessSource === "MEMBERSHIP_ALLOWANCE" || course.entitlement?.enrollmentType === "FREE_ALLOWANCE"
                          ? "Membership Allowance Redeemed"
                          : "Enrolled"}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-stone-500 dark:text-zinc-400">
                      {course.entitlement?.isUnlimited || (course as any).accessSource === "FREE"
                        ? "Lifetime Access"
                        : course.entitlement?.expiresAt || (course as any).accessExpiresAt
                        ? `Valid until ${new Date(course.entitlement?.expiresAt || (course as any).accessExpiresAt).toLocaleDateString()}`
                        : "Active"}
                    </span>
                  </div>

                  {targetLectureId && (
                    <Link
                      href={`/learn/${course.slug}/${targetLectureId}`}
                      className="w-full py-3.5 px-4 bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 dark:hover:bg-violet-500 text-white font-bold text-sm rounded-xl shadow-lg shadow-violet-600/30 transition-transform active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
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
                      <span className="text-[11px] text-stone-500 dark:text-zinc-500 block">
                        Last accessed:
                      </span>
                      <p className="text-xs font-semibold text-stone-800 dark:text-zinc-300 truncate mt-0.5">
                        &quot;{course.lastWatchedLecture.title}&quot;
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-4">
                  {/* Access Duration & Regional Price */}
                  <div className="p-3 bg-stone-50 dark:bg-zinc-900/90 border border-stone-200 dark:border-zinc-800 rounded-xl space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-stone-500 dark:text-zinc-400">Access Duration</span>
                      <span className="text-xs font-semibold text-stone-900 dark:text-zinc-200">
                        {(course as any).isFree || course.priceMinor === 0
                          ? "Lifetime (Free Course)"
                          : course.accessDurationDays
                          ? `${course.accessDurationDays} Days`
                          : "Lifetime Access"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-stone-500 dark:text-zinc-400">Individual Price</span>
                      <PriceBadge
                        priceMinor={course.priceMinor}
                        currency={course.currency}
                        formattedPrice={(course as any).formattedPrice}
                        isEnrolled={course.isEnrolled}
                        isFree={(course as any).isFree || course.priceMinor === 0}
                        size="md"
                      />
                    </div>
                    <div className="text-[11px] text-stone-600 dark:text-zinc-400 border-t border-stone-200 dark:border-zinc-800/80 pt-2">
                      Fixed Credit Rule: Unlocks for <strong className="text-violet-700 dark:text-violet-400 font-bold">strictly 1 credit</strong> (<code className="font-mono text-[10px]">DEC-002</code>).
                    </div>
                  </div>

                  {/* Membership Pass Notice */}
                  <div className="p-3 rounded-xl bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800/40 text-[11px] text-violet-900 dark:text-violet-300">
                    <span className="font-bold block mb-0.5">Membership Inclusion:</span>
                    <span>Directly included in <strong className="font-semibold">Plus Pass &amp; Elite Pass</strong> without consuming credits.</span>
                  </div>

                  {enrollError && (
                    <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-xs text-rose-800 dark:text-rose-300 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      <span>{enrollError}</span>
                    </div>
                  )}

                  {enrollSuccess && (
                    <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{enrollSuccess}</span>
                    </div>
                  )}

                  {/* 1. FREE COURSE ENROLLMENT (Case A) */}
                  {((course as any).isFree || course.priceMinor === 0 || course.canEnrollFree) && (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => handleEnroll("enroll_free")}
                        disabled={isEnrolling || isPurchasingWithWallet}
                        className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-lg shadow-emerald-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {isEnrolling ? (
                          <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                          <>
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Enroll Free</span>
                          </>
                        )}
                      </button>
                      <p className="text-[11px] text-stone-500 dark:text-zinc-500 text-center font-mono">
                        Free public access • No membership required
                      </p>
                    </div>
                  )}

                  {/* 2. DIRECT MEMBERSHIP INCLUSION */}
                  {!((course as any).isFree || course.priceMinor === 0) &&
                    ((course as any).access?.isIncludedInMembership ||
                      (course as any).canonical?.access?.source === "MEMBERSHIP_DIRECT" ||
                      (course as any).canonical?.access?.source === "MEMBERSHIP_ALL_ACCESS") && (
                    <div className="p-3.5 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-700/50 space-y-2.5">
                      <div className="flex items-center gap-2 text-violet-800 dark:text-violet-300 text-xs font-bold">
                        <Sparkles className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                        <span>Included with Your Membership</span>
                      </div>
                      <p className="text-xs text-stone-600 dark:text-zinc-400">
                        This course is fully unlocked by your active plan at no additional cost.
                      </p>
                      <button
                        type="button"
                        onClick={() => handleEnroll("enroll_membership")}
                        disabled={isEnrolling}
                        className="w-full py-2.5 px-3 bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 dark:hover:bg-violet-500 active:scale-[0.98] disabled:opacity-50 text-white font-bold text-xs rounded-lg shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {isEnrolling ? (
                          <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Start Course (Included in Plan)</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* 3. MEMBERSHIP ALLOWANCE REDEMPTION (Fixed 1-Credit Invariant DEC-002) */}
                  {!((course as any).isFree || course.priceMinor === 0) &&
                    !((course as any).access?.isIncludedInMembership) &&
                    course.canUseAllowance && (
                    <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-stone-800 dark:text-zinc-300 font-bold flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                          <span>Course Credit Unlock</span>
                        </span>
                        <span className="font-mono text-stone-600 dark:text-zinc-400 text-[11px]">
                          Cost: <strong className="text-violet-700 dark:text-violet-400 font-bold">1 Credit</strong>
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-zinc-400 border-t border-stone-200 dark:border-zinc-800/80 pt-2">
                        <span>Remaining Allowance:</span>
                        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          {course.freeCourseAllowance ?? 0} Credit{(course.freeCourseAllowance ?? 0) === 1 ? "" : "s"}
                        </span>
                      </div>

                      {(course.freeCourseAllowance ?? 0) >= ((course as any).allowanceCost || 1) ? (
                        <button
                          type="button"
                          onClick={() => setIsAllowanceModalOpen(true)}
                          disabled={isEnrolling}
                          className="w-full py-2.5 px-3 bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 dark:hover:bg-violet-500 active:scale-[0.98] disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md shadow-violet-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {isEnrolling ? (
                            <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          ) : (
                            <>
                              <Layers className="w-3.5 h-3.5" />
                              <span>Unlock with 1 Course Credit</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-[11px] text-amber-800 dark:text-amber-300 text-center font-medium">
                          Insufficient course credits remaining this period.
                        </div>
                      )}
                    </div>
                  )}

                  {/* 4. PURCHASE & TRIAL OPTIONS */}
                  {!((course as any).isFree || (course.priceMinor ?? 0) <= 0) && (
                    <div className="space-y-2 pt-1 border-t border-stone-200 dark:border-zinc-800/80">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {/* Buy Course Button */}
                        <button
                          type="button"
                          onClick={() => {
                            if (!user) {
                              router.push(`/login?from=${encodeURIComponent(`/courses/${slug}`)}`);
                              return;
                            }
                            setIsPurchaseModalOpen(true);
                          }}
                          disabled={isPurchasingWithWallet || isEnrolling}
                          className="w-full py-2.5 px-3 bg-stone-100 hover:bg-stone-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 active:scale-[0.98] disabled:opacity-50 text-stone-900 dark:text-white font-bold text-xs rounded-xl border border-stone-300 dark:border-zinc-700 shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {isPurchasingWithWallet ? (
                            <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                          ) : (
                            <>
                              <CreditCard className="w-3.5 h-3.5 text-stone-600 dark:text-zinc-300" />
                              <span>Buy Course</span>
                            </>
                          )}
                        </button>

                        {/* Distinct Free Trial Button */}
                        {(course as any).trialEligible ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (!user) {
                                router.push(`/login?from=${encodeURIComponent(`/courses/${slug}`)}`);
                                return;
                              }
                              setIsTrialModalOpen(true);
                            }}
                            disabled={isActivatingTrial || isEnrolling || isPurchasingWithWallet}
                            className="w-full py-2.5 px-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 active:scale-[0.98] disabled:opacity-50 text-zinc-950 font-bold text-xs rounded-xl shadow-md shadow-amber-500/10 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            {isActivatingTrial ? (
                              <span className="w-3.5 h-3.5 border-2 border-zinc-950/30 border-t-zinc-950 rounded-full animate-spin" />
                            ) : (
                              <>
                                <Sparkles className="w-3.5 h-3.5 text-zinc-950 fill-current" />
                                <span>Start {formatTrialDuration((course as any).trialDurationValue, (course as any).trialDurationUnit, (course as any).trialDurationDays)} Trial</span>
                              </>
                            )}
                          </button>
                        ) : (
                          <div className="py-2 px-3 text-center text-[11px] text-stone-500 dark:text-zinc-500 bg-stone-100 dark:bg-zinc-900/60 rounded-xl border border-stone-200 dark:border-zinc-800/80 flex items-center justify-center">
                            {(course as any).trialUsed ? "Trial Already Used" : "Trial Not Available"}
                          </div>
                        )}
                      </div>

                      {walletBalanceMinor !== null && walletBalanceMinor < (course.priceMinor ?? 0) && (
                        <p className="text-[11px] text-stone-500 dark:text-zinc-500 text-center font-mono">
                          Wallet: {formatMoney({ amountMinor: walletBalanceMinor || 0, currency: course.currency })} (Need {formatMoney({ amountMinor: Math.max(0, (course.priceMinor || 0) - (walletBalanceMinor || 0)), currency: course.currency })} more)
                        </p>
                      )}
                    </div>
                  )}

                  {/* 5. MEMBERSHIP TIERS UNLOCK OPTIONS */}
                  {!((course as any).isFree || course.priceMinor === 0) &&
                    ((course as any).membershipOptions || (course as any).membershipAccessOptions)?.length > 0 && (
                    <div className="p-3.5 bg-stone-50 dark:bg-zinc-900/60 border border-stone-200 dark:border-zinc-800/80 rounded-xl space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-stone-800 dark:text-zinc-300 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                          <span>Unlock with Membership</span>
                        </span>
                        <Link href="/subscribe" className="text-[10px] text-violet-700 dark:text-violet-400 hover:text-violet-800 dark:hover:text-violet-300 font-bold">
                          Compare Plans &rarr;
                        </Link>
                      </div>

                      <div className="space-y-1.5">
                        {((course as any).membershipOptions || (course as any).membershipAccessOptions).map((opt: any) => {
                          const presentation = getTierPresentation({
                            tierName: opt.tierName || opt.name,
                            tierSlug: opt.tierSlug || opt.slug,
                            icon: opt.icon,
                            color: opt.color,
                            chipClasses: opt.chipClasses,
                            accessMode: opt.accessMode,
                            relationship: opt.relationship,
                          });

                          let accessLabel = "Included";
                          if (opt.relationship === "ALL_ACCESS" || opt.accessMode === "ALL_PUBLISHED_COURSES_INCLUDED") {
                            accessLabel = "All-Access";
                          } else if (opt.relationship === "ALLOWANCE_ELIGIBLE" || (opt.accessMode === "UNLIMITED_ALLOWANCE" && opt.relationship !== "NOT_INCLUDED")) {
                            accessLabel = `${opt.allowanceCost || 1} Credit${(opt.allowanceCost || 1) > 1 ? "s" : ""}`;
                          } else if (opt.relationship === "NOT_INCLUDED") {
                            accessLabel = "Not Included";
                          } else if (opt.relationship === "DIRECT_INCLUDED") {
                            accessLabel = "Included";
                          }

                          const isCurrent = opt.isCurrentPlan || opt.isCurrentTier || opt.relationship === "CURRENT_PLAN";

                          return (
                            <div
                              key={opt.tierId || opt.id}
                              className={`flex items-center justify-between p-2 rounded-lg text-xs border ${
                                isCurrent
                                  ? "bg-violet-50 dark:bg-violet-950/30 border-violet-300 dark:border-violet-600/40"
                                  : "bg-white dark:bg-zinc-950/80 border-stone-200 dark:border-zinc-800/80 shadow-2xs"
                              }`}
                            >
                              <div className="flex items-center gap-1.5">
                                <span>{presentation.icon}</span>
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-semibold text-stone-900 dark:text-zinc-200">{presentation.cleanName}</span>
                                    {isCurrent && (
                                      <span className="text-[9px] font-mono uppercase px-1.5 py-0.2 rounded bg-violet-100 dark:bg-violet-600/20 text-violet-800 dark:text-violet-300 border border-violet-200 dark:border-violet-500/30 font-bold">
                                        Your Plan
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[10px] text-stone-500 dark:text-zinc-500 font-mono">
                                    {accessLabel}
                                  </span>
                                </div>
                              </div>

                              <Link
                                href="/subscribe"
                                className="px-2 py-1 rounded bg-stone-100 hover:bg-stone-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-stone-800 dark:text-zinc-300 hover:text-stone-950 dark:hover:text-white text-[10px] font-semibold transition-colors border border-stone-200 dark:border-zinc-700"
                              >
                                {opt.formattedPrice || (opt.priceMinor ? formatRegionalPrice(opt.priceMinor, opt.currency) : "View")}
                              </Link>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Entitlement Features Checklist */}
                  <div className="space-y-2 text-xs text-stone-600 dark:text-zinc-400 pt-3 border-t border-stone-100 dark:border-zinc-800">
                    <div className="font-bold text-stone-800 dark:text-zinc-200 mb-1">Entitlement includes:</div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                      <span>{course.totalLectures || 0} full lectures &amp; HD streaming</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                      <span>Downloadable lab code, scripts &amp; OVA configs</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                      <span>Self-paced progress tracking &amp; personal notes</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 5.0 Commerce Safeguard Confirmation Modals */}
      {/* 1. Individual Course Purchase Checkout Modal (Wallet & Bank Transfer) */}
      {course && (
        <CheckoutModal
          isOpen={isPurchaseModalOpen}
          onClose={() => setIsPurchaseModalOpen(false)}
          item={{
            title: course.title,
            priceMinor: course.priceMinor ?? 0,
            currency: course.currency || "USD",
            formattedPrice: (course as any).formattedPrice,
            purpose: "COURSE_PURCHASE",
            courseId: course.id,
            courseSlug: course.slug,
          }}
          selectedCurrency={selectedCurrency}
          userWalletBalanceMinor={walletBalanceMinor}
          onSuccess={() => {
            if (typeof window !== "undefined") {
              sessionStorage.removeItem("edclipse_pending_checkout");
            }
            setResumableCourseCheckout(false);
            emitPlatformStateSync("COURSE_PURCHASED", { courseSlug: course.slug });
            setEnrollSuccess(`Order submitted successfully for "${course.title}"!`);
          }}
        />
      )}

      {/* 2. Membership Allowance Redemption Confirmation Modal */}
      {course && (
        <ConfirmModal
          isOpen={isAllowanceModalOpen}
          onClose={() => setIsAllowanceModalOpen(false)}
          onConfirm={() => executeEnroll("redeem_allowance")}
          title={`Redeem Course Credit: ${course.title}`}
          badge={{ text: "Membership Allowance", variant: "violet" }}
          description="Use your active membership allowance quota to unlock this full curriculum."
          details={[
            { label: "Course Title", value: course.title },
            {
              label: "Allowance Cost",
              value: `${(course as any).allowanceCost || 1} Credit${((course as any).allowanceCost || 1) > 1 ? "s" : ""}`,
              highlight: true,
            },
            {
              label: "Available Quota (Before)",
              value: `${course.freeCourseAllowance ?? 0} Credits`,
            },
            {
              label: "Remaining Quota (After)",
              value: `${Math.max(0, (course.freeCourseAllowance ?? 0) - ((course as any).allowanceCost || 1))} Credits`,
              highlight: true,
            },
            {
              label: "Access Term",
              value: "Bound to active subscription period",
            },
          ]}
          disclaimer="Access is granted under your current active membership period. Redeemed credits cannot be reversed once lessons have started."
          confirmText="Confirm Credit Redemption"
          cancelText="Cancel"
          isLoading={isEnrolling}
        />
      )}

      {/* 3. Free Trial Activation Confirmation Modal */}
      {course && (
        <ConfirmModal
          isOpen={isTrialModalOpen}
          onClose={() => setIsTrialModalOpen(false)}
          onConfirm={executeActivateTrial}
          title={`Start Course Trial: ${course.title}`}
          badge={{ text: "Free Trial", variant: "amber" }}
          description="Explore this full curriculum and start watching video lectures immediately with zero financial commitment."
          details={[
            { label: "Course Title", value: course.title },
            {
              label: "Trial Duration",
              value: formatTrialDuration((course as any).trialDurationValue, (course as any).trialDurationUnit, (course as any).trialDurationDays),
              highlight: true,
            },
            {
              label: "Cost",
              value: "Free (0 Credits / $0.00)",
            },
            {
              label: "Allowance Quota",
              value: "Does NOT consume course allowance",
            },
          ]}
          disclaimer="You are activating your 1-time course trial. Access automatically concludes upon expiry. Progress and notes remain saved if you choose to purchase or subscribe later."
          confirmText="Start Free Trial"
          cancelText="Cancel"
          isLoading={isActivatingTrial}
        />
      )}
    </div>
  );
}
