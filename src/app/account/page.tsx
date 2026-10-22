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
  HelpCircle,
  X,
  CreditCard,
  MessageSquare,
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

class AccountErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("[AccountErrorBoundary] Caught client-side render exception:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 my-12 max-w-xl mx-auto rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 rounded-full bg-violet-500/10 border border-violet-500/30 text-violet-600 dark:text-violet-400 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-stone-900 dark:text-zinc-100">Unable to display account details</h2>
          <p className="text-xs text-stone-500 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
            A temporary issue occurred while rendering your account overview. Your profile, membership, and enrollments remain secure.
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <button
              onClick={() => {
                this.setState({ hasError: false, error: null });
                window.location.reload();
              }}
              className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold rounded-xl shadow-md transition-colors cursor-pointer"
            >
              Refresh Page
            </button>
            <Link
              href="/"
              className="px-4 py-2 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-zinc-200 text-xs font-medium rounded-xl border border-stone-200 dark:border-stone-700 transition-colors"
            >
              Return Home
            </Link>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function AccountOverviewPage() {
  const router = useRouter();
  const { settings } = useSiteSettings();
  const [loading, setLoading] = useState(true);
  const [account, setAccount] = useState<any>(null);
  const [walletBalanceFormatted, setWalletBalanceFormatted] = useState("");
  const [walletBalanceMinor, setWalletBalanceMinor] = useState(0);
  const [walletCurrency, setWalletCurrency] = useState<string | null>(null);
  const [walletError, setWalletError] = useState(false);
  const [loyaltyPoints, setLoyaltyPoints] = useState(0);
  const [totalReferrals, setTotalReferrals] = useState(0);
  const [loyaltyError, setLoyaltyError] = useState(false);
  const [activeSessionsCount, setActiveSessionsCount] = useState(1);
  const [sessionsError, setSessionsError] = useState(false);
  const [enrolledCourses, setEnrolledCourses] = useState<EnrolledCourse[]>([]);
  const [coursesError, setCoursesError] = useState(false);
  const [showNameModal, setShowNameModal] = useState(false);

  const fetchOverviewData = async () => {
    try {
      setLoading(true);
      const [meRes, coursesRes, walletRes, loyaltyRes, sessionsRes] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }).catch((err) => {
          console.error("Failed to load /api/auth/me:", err);
          return null;
        }),
        fetch("/api/courses", { cache: "no-store" }).catch((err) => {
          console.error("Failed to load /api/courses:", err);
          return null;
        }),
        fetch("/api/wallet", { cache: "no-store" }).catch((err) => {
          console.error("Failed to load /api/wallet:", err);
          return null;
        }),
        fetch("/api/loyalty", { cache: "no-store" }).catch((err) => {
          console.error("Failed to load /api/loyalty:", err);
          return null;
        }),
        fetch("/api/auth/sessions", { cache: "no-store" }).catch((err) => {
          console.error("Failed to load /api/auth/sessions:", err);
          return null;
        }),
      ]);

      if (meRes && meRes.ok) {
        try {
          const meData = await meRes.json();
          setAccount(meData);
        } catch (jsonErr) {
          console.error("Error parsing /api/auth/me response:", jsonErr);
        }
      } else if (meRes && meRes.status === 401) {
        router.push("/login");
        return;
      }

      if (coursesRes && coursesRes.ok) {
        try {
          const cData = await coursesRes.json();
          const enrolled = (cData.courses || []).filter((c: any) => c.isEnrolled);
          setEnrolledCourses(enrolled);
          setCoursesError(false);
        } catch {
          setCoursesError(true);
        }
      } else if (coursesRes) {
        setCoursesError(true);
      }

      if (walletRes && walletRes.ok) {
        try {
          const wData = await walletRes.json();
          setWalletBalanceFormatted(wData.walletBalanceFormatted || "");
          setWalletBalanceMinor(wData.walletBalanceMinor || 0);
          if (typeof wData.currency === "string" && wData.currency.trim()) {
            setWalletCurrency(wData.currency.trim().toUpperCase());
          }
          setWalletError(false);
        } catch {
          setWalletError(true);
        }
      } else if (walletRes) {
        setWalletError(true);
      }

      if (loyaltyRes && loyaltyRes.ok) {
        try {
          const lData = await loyaltyRes.json();
          setLoyaltyPoints(lData.loyaltyPoints || 0);
          setTotalReferrals(lData.stats?.totalReferrals || 0);
          setLoyaltyError(false);
        } catch {
          setLoyaltyError(true);
        }
      } else if (loyaltyRes) {
        setLoyaltyError(true);
      }

      if (sessionsRes && sessionsRes.ok) {
        try {
          const sData = await sessionsRes.json();
          const activeCount = sData.activeCount ?? (sData.sessions || []).filter((s: any) => s.isActive !== false).length;
          setActiveSessionsCount(activeCount || 1);
          setSessionsError(false);
        } catch {
          setSessionsError(true);
        }
      } else if (sessionsRes) {
        setSessionsError(true);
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
  const pricingRegion = user?.pricingRegion || "GLOBAL";
  const effectiveCurrency = walletCurrency || (pricingRegion === "PK" ? "PKR" : pricingRegion === "IN" ? "INR" : "USD");

  // Region badge text
  const regionLabel =
    pricingRegion === "PK"
      ? "PK (Pakistan)"
      : pricingRegion === "IN"
      ? "IN (India)"
      : "GLOBAL (International)";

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

  const formatSafeDate = (d?: string | null | Date, fallback: string = "—"): string => {
    if (!d) return fallback;
    try {
      const parsed = new Date(d);
      return isNaN(parsed.getTime()) ? fallback : parsed.toLocaleDateString();
    } catch {
      return fallback;
    }
  };

  // Safe numerical allowance normalization
  const rawAllowance = user?.freeCourseAllowance;
  const isUnlimitedAllowance = Boolean(
    user?.isUnlimited ||
    user?.membership?.isUnlimited ||
    (typeof rawAllowance === "object" && rawAllowance?.isUnlimited) ||
    membershipType === "UNLIMITED"
  );
  const allowanceRemaining =
    typeof rawAllowance === "number"
      ? rawAllowance
      : typeof rawAllowance?.remaining === "number"
      ? rawAllowance.remaining
      : typeof user?.freeCourseAllowanceRemaining === "number"
      ? user.freeCourseAllowanceRemaining
      : 0;
  const allowanceTotal =
    typeof rawAllowance === "number"
      ? rawAllowance
      : typeof rawAllowance?.total === "number"
      ? rawAllowance.total
      : typeof user?.freeCourseAllowanceTotal === "number"
      ? user.freeCourseAllowanceTotal
      : 0;

  const activeSubscription = user?.activeSubscription;
  const planName =
    activeSubscription?.tierName ||
    activeSubscription?.offerName ||
    (membershipType === "UNLIMITED" ? "Lifetime Unlimited" : hasActiveMembership ? "Active Membership" : "Starter Learner");

  return (
    <div className="min-h-screen bg-stone-100 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 flex flex-col font-sans antialiased">
      <Navbar user={user} />

      <AccountErrorBoundary>
        <main className="flex-1 max-w-7xl xl:max-w-[1440px] 2xl:max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8 space-y-8">
          
          {/* Navigation Breadcrumb & Subpage Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 dark:border-[#272732] pb-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-600 dark:text-violet-400">
                <span className="w-2 h-2 rounded-full bg-violet-500 animate-pulse" />
                <span>Student Control Center</span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-zinc-100 mt-1 flex items-center gap-2.5">
                <User className="w-6 h-6 text-violet-600 dark:text-violet-400" />
                <span>Account &amp; Profile</span>
              </h1>
            </div>

            {/* Subpage Links */}
            <div className="flex items-center gap-1.5 bg-stone-200/80 dark:bg-stone-900/80 p-1 rounded-xl border border-stone-300 dark:border-stone-800 text-xs font-medium max-w-full overflow-x-auto no-scrollbar">
              <span className="px-3 py-1.5 rounded-lg bg-white dark:bg-stone-800 text-violet-600 dark:text-violet-400 font-semibold shadow-xs whitespace-nowrap">
                Overview
              </span>
              <Link
                href="/account/security"
                className="px-3 py-1.5 rounded-lg text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200 hover:bg-stone-300/40 dark:hover:bg-zinc-800/50 transition-colors whitespace-nowrap"
              >
                Security &amp; Sessions
              </Link>
              <Link
                href="/wallet"
                className="px-3 py-1.5 rounded-lg text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200 hover:bg-stone-300/40 dark:hover:bg-zinc-800/50 transition-colors whitespace-nowrap"
              >
                Digital Wallet
              </Link>
              <Link
                href="/rewards"
                className="px-3 py-1.5 rounded-lg text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200 hover:bg-stone-300/40 dark:hover:bg-zinc-800/50 transition-colors whitespace-nowrap"
              >
                Rewards Hub
              </Link>
              <Link
                href="/subscribe"
                className="px-3 py-1.5 rounded-lg text-violet-600 dark:text-violet-400 hover:text-violet-700 dark:hover:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-950/40 transition-colors whitespace-nowrap"
              >
                Memberships
              </Link>
            </div>
          </div>

          {/* Top Profile Header Hero */}
          <section className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 sm:p-8 shadow-sm">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              {loading || !user ? (
                <div className="flex items-center gap-5 animate-pulse">
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-stone-200 dark:bg-stone-800 shrink-0" />
                  <div className="space-y-2">
                    <div className="h-6 w-48 bg-stone-200 dark:bg-stone-800 rounded" />
                    <div className="h-4 w-32 bg-stone-200 dark:bg-stone-800 rounded" />
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-5">
                  <div className="relative shrink-0">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-800 text-white flex items-center justify-center font-extrabold text-2xl shadow-lg shadow-violet-900/20 border border-violet-400/30">
                      {user?.name ? user.name[0].toUpperCase() : "S"}
                    </div>
                    <span
                      className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 border-2 border-white dark:border-[#12121a] flex items-center justify-center text-[10px] text-white"
                      title="Verified Student Account"
                    >
                      ✓
                    </span>
                  </div>
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h2 className="text-xl sm:text-2xl font-bold text-stone-900 dark:text-zinc-100">{user?.name || "Student"}</h2>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800/60 font-mono">
                        {user?.status || "ACTIVE"}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold bg-violet-100 dark:bg-violet-950/80 text-violet-800 dark:text-violet-300 border border-violet-300 dark:border-violet-800/60">
                        {regionLabel}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-stone-500 dark:text-zinc-400 mt-1 font-mono">
                      {user?.email} • Student ID: <span className="text-violet-600 dark:text-violet-400">{user?.id?.slice(0, 12) || "USR-2026"}</span>
                    </p>
                    <div className="flex items-center gap-4 mt-3 text-xs text-stone-600 dark:text-zinc-400 flex-wrap">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-violet-500" />
                        {devicePolicy === "TWO_DEVICES" ? "Dual Device Policy" : "Single Device Active"}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${isMfaEnabled ? "bg-emerald-500" : "bg-amber-500"}`} />
                        {isMfaEnabled ? "2FA Protected" : "2FA Recommended"}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-blue-500" />
                        Currency: <strong className="text-stone-800 dark:text-zinc-200">{effectiveCurrency}</strong>
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-3 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setShowNameModal(true)}
                  className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/80 hover:bg-stone-100 dark:hover:bg-stone-700 text-stone-800 dark:text-zinc-200 text-xs font-semibold shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <User className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                  <span>Profile Info</span>
                </button>
                <Link
                  href="/account/security"
                  className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shadow-xs btn-specular transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <Shield className="w-4 h-4" />
                  <span>Security Settings</span>
                </Link>
                <button
                  type="button"
                  onClick={fetchOverviewData}
                  disabled={loading}
                  className="p-2.5 text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100 rounded-xl hover:bg-stone-100 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-800 transition-colors cursor-pointer shrink-0"
                  title="Refresh Overview"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
                </button>
              </div>
            </div>
          </section>

          {/* 30-Day Membership Allowance & Status Card (DEC-026 & DEC-027) */}
          <section className="bg-zinc-900 bg-gradient-to-r from-violet-950/40 via-purple-950/20 to-zinc-900 border border-violet-800/30 rounded-2xl p-6 sm:p-7 relative overflow-hidden shadow-lg">
            <div className="absolute -right-16 -top-16 w-56 h-56 bg-violet-600/10 rounded-full blur-3xl pointer-events-none" />
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 relative z-10">
              <div className="space-y-3 max-w-2xl">
                <div className="flex items-center gap-2.5">
                  <span className="px-2.5 py-0.5 rounded-md text-[11px] font-mono font-bold tracking-wide uppercase bg-violet-600 text-white shadow-xs">
                    {planName}
                  </span>
                  <span className="text-xs text-violet-300/80 font-mono">30-Day Allowance Cycle</span>
                </div>
                <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">Active Membership Entitlements</h2>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  {hasActiveMembership ? (
                    <>
                      Your active plan provides access to course streaming and monthly catalog selection credits.
                      Per institutional rule <strong className="text-violet-300">DEC-027</strong>, unused credits refresh every 30 days and do not accumulate.
                    </>
                  ) : (
                    <>
                      You currently do not have an active membership pass. Subscribe to a 30-day membership tier to unlock full-length courses, curriculum materials, and offline notes.
                    </>
                  )}
                </p>
                <div className="flex items-center gap-4 text-xs text-zinc-400 font-mono pt-1">
                  <span>Next Renewal: <strong className="text-zinc-200">{membershipExpiresAt ? formatSafeDate(membershipExpiresAt) : "None scheduled"}</strong></span>
                  <span>•</span>
                  <span className={!isUnlimitedAllowance && membershipDaysRemaining <= 3 && membershipDaysRemaining > 0 ? "text-amber-400 font-semibold" : "text-violet-400 font-semibold"}>
                    {membershipType === "UNLIMITED"
                      ? "No Expiry"
                      : hasActiveMembership
                      ? `${membershipDaysRemaining} Days Remaining`
                      : "Inactive"}
                  </span>
                </div>
              </div>

              {/* Allowance Meter */}
              <div className="bg-black/50 border border-violet-500/20 rounded-xl p-5 w-full lg:w-72 shrink-0 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400 font-medium">Course Unlocks:</span>
                  <span className="text-base font-bold text-violet-400 font-mono">
                    {isUnlimitedAllowance ? "Unlimited" : `${allowanceRemaining} / ${allowanceTotal} Left`}
                  </span>
                </div>
                {/* Progress bar */}
                <div className="w-full bg-zinc-800 rounded-full h-2.5 overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-violet-600 to-indigo-500 h-2.5 rounded-full transition-all duration-300"
                    style={{
                      width: isUnlimitedAllowance
                        ? "100%"
                        : allowanceTotal > 0
                        ? `${Math.min(100, Math.max(0, (allowanceRemaining / allowanceTotal) * 100))}%`
                        : "0%",
                    }}
                  />
                </div>
                <p className="text-[11px] text-zinc-400 leading-tight">
                  {isUnlimitedAllowance
                    ? "Full unlimited catalog access unlocked."
                    : `${allowanceRemaining} unlock credit(s) available this 30-day period.`}
                </p>
                <Link
                  href="/subscribe"
                  className="w-full text-center text-xs font-semibold text-violet-400 hover:text-violet-300 hover:underline pt-1 block"
                >
                  Manage Membership &amp; Upgrades →
                </Link>
              </div>
            </div>
          </section>

          {/* Quick Metrics Grid */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Metric 1: Wallet Balance */}
            <Link
              href="/wallet"
              className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] hover:border-violet-500/50 p-5 rounded-2xl shadow-xs transition-all group block"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">Digital Wallet</span>
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                  <Wallet className="w-4 h-4" />
                </div>
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono text-stone-900 dark:text-zinc-100 mt-2">
                {walletError || loading ? "—" : walletBalanceFormatted || `${effectiveCurrency} 0.00`}
              </div>
              <p className="text-[11px] text-stone-500 dark:text-zinc-400 mt-1 flex items-center justify-between">
                <span>Locked to {effectiveCurrency}</span>
                <span className="text-violet-600 dark:text-violet-400 group-hover:translate-x-0.5 transition-transform">Top Up →</span>
              </p>
            </Link>

            {/* Metric 2: Loyalty Rewards */}
            <Link
              href="/rewards"
              className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] hover:border-violet-500/50 p-5 rounded-2xl shadow-xs transition-all group block"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">Loyalty Rewards</span>
                <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center">
                  <Award className="w-4 h-4" />
                </div>
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono text-stone-900 dark:text-zinc-100 mt-2">
                {loyaltyError ? "—" : `${loyaltyPoints} PTS`}
              </div>
              <p className="text-[11px] text-stone-500 dark:text-zinc-400 mt-1 flex items-center justify-between">
                <span>{totalReferrals} referrals sent</span>
                <span className="text-violet-600 dark:text-violet-400 group-hover:translate-x-0.5 transition-transform">Redeem →</span>
              </p>
            </Link>

            {/* Metric 3: Active Device Sessions */}
            <Link
              href="/account/security"
              className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] hover:border-violet-500/50 p-5 rounded-2xl shadow-xs transition-all group block"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">Device Security</span>
                <div className="w-8 h-8 rounded-lg bg-violet-500/10 text-violet-500 flex items-center justify-center">
                  <Laptop className="w-4 h-4" />
                </div>
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono text-stone-900 dark:text-zinc-100 mt-2">
                {sessionsError ? "1 Active" : `${activeSessionsCount} Active`}
              </div>
              <p className="text-[11px] text-stone-500 dark:text-zinc-400 mt-1 flex items-center justify-between">
                <span>{devicePolicy === "TWO_DEVICES" ? "Up to 2 Devices" : "Single Device Limit"}</span>
                <span className="text-violet-600 dark:text-violet-400 group-hover:translate-x-0.5 transition-transform">Manage →</span>
              </p>
            </Link>

            {/* Metric 4: Support Desk */}
            <Link
              href="/support"
              className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] hover:border-violet-500/50 p-5 rounded-2xl shadow-xs transition-all group block"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">Support Desk</span>
                <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-500 flex items-center justify-center">
                  <MessageSquare className="w-4 h-4" />
                </div>
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono text-stone-900 dark:text-zinc-100 mt-2">
                Engineering Desk
              </div>
              <p className="text-[11px] text-stone-500 dark:text-zinc-400 mt-1 flex items-center justify-between">
                <span>Direct 1-on-1 Assistance</span>
                <span className="text-violet-600 dark:text-violet-400 group-hover:translate-x-0.5 transition-transform">Open Desk →</span>
              </p>
            </Link>
          </section>

          {/* Enrolled Courses Progress Summary */}
          <section className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 sm:p-7 shadow-sm space-y-5">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
                  <Layers className="w-5 h-5 text-violet-600 dark:text-violet-400" />
                  <span>Enrolled Courses ({enrolledCourses.length})</span>
                </h3>
                <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5">
                  Track your lecture completion progress and jump right back into active player lessons.
                </p>
              </div>
              <Link
                href="/my-learning/library"
                className="text-xs text-violet-600 dark:text-violet-400 hover:underline flex items-center gap-1 font-semibold"
              >
                <span>View Full Library</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {coursesError ? (
              <div className="p-8 rounded-xl bg-stone-50 dark:bg-stone-900/40 border border-dashed border-stone-300 dark:border-stone-800 text-center space-y-2">
                <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
                <p className="text-xs text-stone-600 dark:text-zinc-400">
                  Unable to load your enrolled courses at this moment.
                </p>
                <button
                  type="button"
                  onClick={fetchOverviewData}
                  className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-stone-200 dark:bg-stone-800 hover:bg-stone-300 dark:hover:bg-stone-700 text-stone-800 dark:text-zinc-200 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
                >
                  <span>Retry</span>
                </button>
              </div>
            ) : enrolledCourses.length === 0 ? (
              <div className="p-8 rounded-xl bg-stone-50 dark:bg-stone-900/40 border border-dashed border-stone-300 dark:border-stone-800 text-center space-y-2">
                <BookOpen className="w-8 h-8 text-stone-400 dark:text-zinc-600 mx-auto" />
                <p className="text-xs text-stone-600 dark:text-zinc-400">
                  You are not currently enrolled in any courses.
                </p>
                <Link
                  href="/"
                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white rounded-xl text-xs font-semibold shadow-xs"
                >
                  <span>Browse Catalog</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {enrolledCourses.slice(0, 3).map((c) => {
                  const enrollmentType = c.enrollmentType || c.entitlement?.enrollmentType || "ENROLLED";
                  const status = c.accessStatus || (c.hasAccess ? "ACTIVE" : "EXPIRED");

                  return (
                    <div
                      key={c.id}
                      className="bg-stone-50/50 dark:bg-stone-900/40 border border-stone-200 dark:border-[#272732] rounded-2xl overflow-hidden shadow-xs flex flex-col justify-between hover:border-violet-500/40 transition-all"
                    >
                      <div className="p-5 space-y-4">
                        <div className="flex items-center justify-between">
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-violet-100 dark:bg-violet-950/80 text-violet-800 dark:text-violet-300">
                            {enrollmentType.replace(/_/g, " ")}
                          </span>
                          <span className="text-xs font-mono font-bold text-violet-600 dark:text-violet-400">
                            {c.progressPercentage}%
                          </span>
                        </div>
                        <div>
                          <h4 className="font-bold text-sm text-stone-900 dark:text-zinc-100 line-clamp-1">
                            {c.title}
                          </h4>
                          <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5 font-mono">
                            {c.completedLectures || 0} of {c.totalLectures || 0} lectures completed
                          </p>
                        </div>
                        <div className="w-full bg-stone-200 dark:bg-stone-800 rounded-full h-2 overflow-hidden">
                          <div
                            className="bg-violet-600 h-2 rounded-full transition-all duration-300"
                            style={{ width: `${Math.min(100, Math.max(0, c.progressPercentage))}%` }}
                          />
                        </div>
                        {c.lastWatchedLecture?.title && (
                          <p className="text-[11px] text-stone-500 dark:text-zinc-400 bg-white dark:bg-stone-950/60 p-2.5 rounded-lg border border-stone-200 dark:border-stone-800">
                            Last Watched: <strong className="text-stone-800 dark:text-zinc-200">{c.lastWatchedLecture.title}</strong>
                          </p>
                        )}
                      </div>
                      <div className="p-4 bg-white dark:bg-stone-900/60 border-t border-stone-200 dark:border-[#272732] flex items-center justify-between">
                        <span className={`text-xs font-mono ${status === "ACTIVE" ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
                          {status === "ACTIVE" ? "Access Active" : `Access ${status.replace(/_/g, " ")}`}
                        </span>
                        <Link
                          href={
                            c.lastWatchedLecture?.id
                              ? `/learn/${c.slug}/${c.lastWatchedLecture.id}`
                              : `/courses/${c.slug}`
                          }
                          className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shadow-xs transition-colors"
                        >
                          {c.progressPercentage > 0 ? "Continue →" : "Start Course →"}
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

        </main>
      </AccountErrorBoundary>

      {/* Profile Name Information Modal (Founder Exception #1) */}
      {showNameModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-800 pb-3">
              <h3 className="font-bold text-base text-stone-900 dark:text-zinc-100 flex items-center gap-2">
                <User className="w-5 h-5 text-violet-600 dark:text-violet-400" />
                <span>Student Profile Name</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowNameModal(false)}
                className="text-stone-400 hover:text-stone-600 dark:hover:text-zinc-200 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-stone-600 dark:text-zinc-300 leading-relaxed">
              <div className="space-y-1">
                <label className="font-semibold text-stone-700 dark:text-zinc-300">Current Registered Name</label>
                <input
                  type="text"
                  readOnly
                  value={user?.name || "Student"}
                  className="w-full bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl px-3.5 py-2 text-stone-500 dark:text-zinc-400 cursor-not-allowed select-all"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800/40 space-y-1.5">
                <p className="font-bold text-violet-900 dark:text-violet-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
                  <span>Institutional Verification Policy</span>
                </p>
                <p className="text-[11px] text-violet-800 dark:text-violet-300/80 leading-normal">
                  To protect course completion certificates and institutional credentials from unauthorized transfer, self-service name changes are locked. If you need to correct your legal name or spelling, please submit a ticket to the Engineering Support Desk.
                </p>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowNameModal(false)}
                className="px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-zinc-300 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
              <Link
                href="/support"
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shadow-xs"
              >
                Contact Support Desk →
              </Link>
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
