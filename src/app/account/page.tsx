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
  Copy,
  Check,
  Gift,
  Award,
  Share2,
  Zap,
  Target,
  Wallet,
  CreditCard,
} from "lucide-react";

interface AccountData {
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
    status: string;
    referralCode?: string;
    referredByCode?: string;
    loyaltyPoints?: number;
    membership: {
      type: string;
      isActive: boolean;
      isUnlimited: boolean;
      startedAt: string | null;
      expiresAt: string | null;
      daysRemaining: number;
    };
    activeSubscription?: {
      id: string;
      offerName: string;
      durationDays: number;
      totalAllowance: number;
      startedAt: string;
      expiresAt: string;
    } | null;
    freeCourseAllowance: {
      total: number;
      used: number;
      remaining: number;
      isUnlimited: boolean;
      offerName?: string | null;
    };
    trial?: {
      used: boolean;
      courseId: string | null;
      startedAt: string | null;
      expiresAt: string | null;
      isActive: boolean;
    };
    walletBalanceMinor?: number;
    enrolledCoursesCount: number;
    mustChangePassword?: boolean;
  };
}

interface LoyaltyData {
  loyaltyPoints: number;
  referralCode: string | null;
  referralLink: string | null;
  hasActiveSubscription?: boolean;
  activeSubscriptionExpiresAt?: string | null;
  loyaltySetting?: {
    referralProgramEnabled: boolean;
    pointsPerQualifiedReferral: number;
  };
  stats: {
    totalReferrals: number;
    qualifiedReferrals: number;
    pendingReferrals: number;
  };
  rewards: Array<{
    id: string;
    name: string;
    description: string | null;
    badge?: string | null;
    costPoints: number;
    rewardType: string;
    fulfillmentType?: string;
    durationDays?: number | null;
    courseAllowance?: number | null;
    instructions?: string | null;
    status?: string;
  }>;
  redemptions?: Array<{
    id: string;
    rewardNameSnapshot: string;
    pointsSpent: number;
    fulfillmentType: string;
    status: string;
    createdAt: string;
    fulfilledAt?: string | null;
  }>;
}

interface OfferOption {
  id: string;
  name: string;
  badge: string | null;
  studentDescription: string | null;
  durationDays: number;
  baseAllowance: number;
  bonusAllowance: number;
  priceMinor: number;
  bonusLoyaltyPoints: number;
  eligibility: string;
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

interface WalletData {
  walletBalanceMinor: number;
  walletBalanceFormatted: string;
  transactions: Array<{
    id: string;
    amountMinor: number;
    currency: string;
    type: string;
    status: string;
    source: string;
    description?: string | null;
    createdAt: string;
  }>;
}

export default function AccountPage() {
  const router = useRouter();
  const [account, setAccount] = useState<AccountData | null>(null);
  const [enrolledCourses, setEnrolledCourses] = useState<EnrolledCourse[]>([]);
  const [loyaltyData, setLoyaltyData] = useState<LoyaltyData | null>(null);
  const [availableOffers, setAvailableOffers] = useState<OfferOption[]>([]);
  const [walletData, setWalletData] = useState<WalletData | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isRedeeming, setIsRedeeming] = useState<string | null>(null);
  const [isSubscribing, setIsSubscribing] = useState<string | null>(null);
  const [isPurchasingOfferWithWallet, setIsPurchasingOfferWithWallet] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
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

  const loadAccountData = async () => {
    try {
      const [meRes, coursesRes, loyaltyRes, offersRes, walletRes] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }),
        fetch("/api/courses", { cache: "no-store" }),
        fetch("/api/loyalty", { cache: "no-store" }),
        fetch("/api/offers", { cache: "no-store" }),
        fetch("/api/wallet", { cache: "no-store" }).catch(() => null),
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

      if (loyaltyRes.ok) {
        const loyaltyJson = await loyaltyRes.json();
        setLoyaltyData(loyaltyJson);
      }

      if (offersRes.ok) {
        const offersJson = await offersRes.json();
        setAvailableOffers(offersJson.offers || []);
      }

      if (walletRes && walletRes.ok) {
        const walletJson = await walletRes.json();
        setWalletData(walletJson);
      }
    } catch (err) {
      console.error("Account load error:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAccountData();
  }, [router]);

  const handleCopyReferral = () => {
    if (!loyaltyData?.referralLink) return;
    navigator.clipboard.writeText(loyaltyData.referralLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleRedeemReward = async (rewardId: string, rewardName: string) => {
    if (isRedeeming) return;
    try {
      setIsRedeeming(rewardId);
      setActionNotice(null);
      const res = await fetch("/api/loyalty/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rewardId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({ type: "success", text: `Redeemed ${rewardName} successfully!` });
        await loadAccountData();
      } else {
        setActionNotice({ type: "error", text: data.error || "Failed to redeem reward." });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error redeeming reward." });
    } finally {
      setIsRedeeming(null);
    }
  };

  const handleSubscribeOffer = async (offerId: string, offerName: string) => {
    if (isSubscribing) return;
    try {
      setIsSubscribing(offerId);
      setActionNotice(null);
      const res = await fetch(`/api/offers/${offerId}/subscribe`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({ type: "success", text: `Subscribed to ${offerName} successfully!` });
        await loadAccountData();
      } else {
        setActionNotice({ type: "error", text: data.error || "Failed to activate subscription." });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error activating offer." });
    } finally {
      setIsSubscribing(null);
    }
  };

  const handlePurchaseOfferWithWallet = async (offerId: string, offerName: string) => {
    if (isPurchasingOfferWithWallet) return;
    try {
      setIsPurchasingOfferWithWallet(offerId);
      setActionNotice(null);
      const res = await fetch(`/api/offers/${offerId}/purchase-with-wallet`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({
          type: "success",
          text: `Successfully activated ${offerName} using your wallet balance!`,
        });
        await loadAccountData();
      } else {
        setActionNotice({
          type: "error",
          text: data.error || "Failed to purchase subscription with wallet.",
        });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error processing wallet purchase." });
    } finally {
      setIsPurchasingOfferWithWallet(null);
    }
  };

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

        {/* Action Notice */}
        {actionNotice && (
          <div
            className={`p-4 rounded-2xl text-xs flex items-center justify-between gap-3 animate-fade-in ${
              actionNotice.type === "success"
                ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-300"
                : "bg-rose-500/10 border border-rose-500/30 text-rose-300"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {actionNotice.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{actionNotice.text}</span>
            </div>
            <button
              onClick={() => setActionNotice(null)}
              className="text-zinc-400 hover:text-zinc-200 text-sm font-bold px-1"
            >
              ×
            </button>
          </div>
        )}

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

        {/* Membership, Free Allowance & Wallet Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Membership Card */}
          <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-violet-400 text-xs font-semibold uppercase tracking-wider">
                <Clock className="w-4 h-4" />
                <span>Platform Membership</span>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap ${
                  membership?.isUnlimited
                    ? "bg-violet-500/10 text-violet-300 border-violet-500/30"
                    : membership?.isActive
                    ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                    : membership?.type === "NONE" || !membership?.expiresAt
                    ? "bg-zinc-800 text-zinc-300 border-zinc-700"
                    : "bg-rose-500/10 text-rose-300 border-rose-500/30"
                }`}
              >
                {membership?.isUnlimited
                  ? "Unlimited"
                  : membership?.isActive
                  ? "Active"
                  : membership?.type === "NONE" || !membership?.expiresAt
                  ? "Free Tier"
                  : "Expired"}
              </span>
            </div>

            <div>
              <div className="text-3xl font-extrabold text-zinc-100 tracking-tight">
                {membership?.isUnlimited ? (
                  "Unlimited Access"
                ) : membership?.isActive ? (
                  <>
                    {membership?.daysRemaining}{" "}
                    <span className="text-sm font-normal text-zinc-400">
                      days remaining
                    </span>
                  </>
                ) : (
                  "Free Tier"
                )}
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                {membership?.isUnlimited
                  ? "Permanent access granted by administrator."
                  : membership?.isActive && membership?.expiresAt
                  ? `Access valid until ${new Date(
                      membership.expiresAt
                    ).toLocaleDateString()}`
                  : user?.trial?.isActive && user.trial.expiresAt
                  ? `24-Hour Trial Active until ${new Date(user.trial.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`
                  : !user?.trial?.used
                  ? "1 Free 24-Hour Course Trial available for activation."
                  : "Trial expired. Purchase an offer or course to unlock access."}
              </p>
            </div>

            <div className="pt-2 border-t border-zinc-800/80 text-[11px] text-zinc-500 flex items-center justify-between">
              <span>Subscription Plan:</span>
              <span className="font-medium text-violet-300 truncate max-w-[180px] text-right">
                {user?.activeSubscription?.offerName || (membership?.isActive ? "Standard Membership" : "Free Tier (Pay-As-You-Go)")}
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
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-indigo-500/10 text-indigo-300 border border-indigo-500/30 whitespace-nowrap">
                {allowance?.isUnlimited ? "Unlimited" : `${allowance?.total ?? 0} Allowance`}
              </span>
            </div>

            <div>
              <div className="text-3xl font-extrabold text-zinc-100 tracking-tight">
                {allowance?.isUnlimited ? (
                  "Unlimited"
                ) : (
                  <>
                    {allowance?.used ?? 0}{" "}
                    <span className="text-sm font-normal text-zinc-400">
                      of {allowance?.total ?? 0} used
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                {allowance?.isUnlimited
                  ? "You can enroll in any course without consuming free slots."
                  : `${allowance?.remaining ?? 0} free course enrollment slot(s) remaining.`}
              </p>
            </div>

            <div className="pt-2 border-t border-zinc-800/80 text-[11px] text-zinc-500 flex items-center justify-between">
              <span>Remaining Slots:</span>
              <span className="font-mono text-zinc-300 font-semibold">
                {allowance?.isUnlimited ? "∞" : allowance?.remaining ?? 0}
              </span>
            </div>
          </div>

          {/* Edclipse Wallet Card */}
          <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold uppercase tracking-wider">
                <Wallet className="w-4 h-4" />
                <span>Edclipse Wallet</span>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 whitespace-nowrap">
                Stored Balance
              </span>
            </div>

            <div>
              <div className="text-3xl font-extrabold text-emerald-400 tracking-tight font-mono">
                {walletData?.walletBalanceFormatted || "$0.00"}
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                Available to purchase courses or activate memberships anytime.
              </p>
            </div>

            <div className="pt-2 border-t border-zinc-800/80 text-[11px] text-zinc-500 flex items-center justify-between">
              <span>Ledger Records:</span>
              <span className="font-mono text-zinc-300 font-semibold">
                {walletData?.transactions?.length ?? 0}
              </span>
            </div>
          </div>
        </div>

        {/* Loyalty & Referral Rewards */}
        <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <Award className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                  <span>Loyalty &amp; Referral Rewards</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/30">
                    {loyaltyData?.loyaltyPoints ?? 0} Pts
                  </span>
                </h3>
                <p className="text-xs text-zinc-400">
                  Earn {loyaltyData?.loyaltySetting?.pointsPerQualifiedReferral || 50} points whenever a referred friend activates an eligible platform subscription.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 bg-zinc-950/80 border border-zinc-800 px-3 py-1.5 rounded-xl text-xs">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-zinc-400">Balance:</span>
              <span className="font-bold text-amber-300 font-mono">
                {loyaltyData?.loyaltyPoints ?? 0}
              </span>
              <span className="text-zinc-500 text-[11px]">pts</span>
            </div>
          </div>

          {/* Referral Progress UX Banner */}
          {(() => {
            const subReward = loyaltyData?.rewards?.find((r) => r.rewardType === "FREE_SUBSCRIPTION") || {
              name: "Free 45-Day Subscription",
              costPoints: 250,
            };
            const goalPoints = subReward.costPoints || 250;
            const currentPoints = loyaltyData?.loyaltyPoints ?? 0;
            const pointsPerRef = loyaltyData?.loyaltySetting?.pointsPerQualifiedReferral || 50;
            const qualifiedCount = loyaltyData?.stats?.qualifiedReferrals ?? 0;
            const targetRefs = Math.ceil(goalPoints / pointsPerRef);
            const remainingRefs = Math.max(0, Math.ceil((goalPoints - currentPoints) / pointsPerRef));
            const progressPct = Math.min(100, Math.round((currentPoints / goalPoints) * 100));

            return (
              <div className="p-4 rounded-xl bg-gradient-to-br from-violet-950/30 via-zinc-950/60 to-amber-950/20 border border-zinc-800/90 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <Target className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="text-zinc-300 font-medium">Next Milestone Reward:</span>
                    <strong className="text-zinc-100 font-semibold">{subReward.name}</strong>
                  </div>

                  <div className="flex items-center gap-3 text-[11px] font-mono">
                    <span className="text-zinc-400">
                      Qualified: <strong className="text-amber-300">{qualifiedCount}/{targetRefs}</strong>
                    </span>
                    <span className="text-zinc-600">•</span>
                    <span className="text-zinc-400">
                      Points: <strong className="text-amber-300">{currentPoints}/{goalPoints} pts</strong>
                    </span>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full bg-zinc-800/80 rounded-full h-2.5 overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-amber-500 via-violet-500 to-emerald-400 h-full rounded-full transition-all duration-500 shadow-sm"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-0.5">
                  <span>
                    {currentPoints >= goalPoints ? (
                      <span className="text-emerald-400 font-medium flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        You have earned enough points to claim {subReward.name}!
                      </span>
                    ) : (
                      <span>
                        <strong className="text-amber-300">{remainingRefs}</strong> more successful referral{remainingRefs === 1 ? "" : "s"} to earn this reward
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-zinc-500">{progressPct}%</span>
                </div>
              </div>
            );
          })()}

          {/* Referral Link & Authoritative Counts */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 space-y-2">
              <label className="block text-xs font-medium text-zinc-400">
                Your Personal Referral Link &amp; Code ({loyaltyData?.referralCode || "Generating..."})
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={loyaltyData?.referralLink || ""}
                  className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-zinc-300 select-all"
                />
                <button
                  onClick={handleCopyReferral}
                  disabled={!loyaltyData?.referralLink}
                  className="px-3.5 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-md shadow-violet-600/20 shrink-0"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-[11px] text-zinc-500">
                Share this link with friends. Anti-abuse verification applies: points award upon eligible subscription activation.
              </p>
            </div>

            {/* Authoritative Referral Counts */}
            <div className="grid grid-cols-3 gap-2 p-3 bg-zinc-950/60 border border-zinc-800/80 rounded-xl text-center">
              <div>
                <span className="text-[10px] text-zinc-500 uppercase block font-medium">Invites</span>
                <span className="text-base font-bold text-zinc-200 font-mono">
                  {loyaltyData?.stats?.totalReferrals ?? 0}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-emerald-400 uppercase block font-medium">Qualified</span>
                <span className="text-base font-bold text-emerald-300 font-mono">
                  {loyaltyData?.stats?.qualifiedReferrals ?? 0}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-amber-400 uppercase block font-medium">Pending</span>
                <span className="text-base font-bold text-amber-300 font-mono">
                  {loyaltyData?.stats?.pendingReferrals ?? 0}
                </span>
              </div>
            </div>
          </div>

          {/* Reward Catalog */}
          <div className="space-y-3 pt-2 border-t border-zinc-800/60">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Gift className="w-3.5 h-3.5 text-violet-400" />
              <span>Redeem Rewards</span>
            </h4>

            {(!loyaltyData?.rewards || loyaltyData.rewards.length === 0) ? (
              <p className="text-xs text-zinc-500 italic">No rewards currently configured in the catalog.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {loyaltyData.rewards.map((reward) => {
                  const userPoints = loyaltyData.loyaltyPoints ?? 0;
                  const canAfford = userPoints >= reward.costPoints;
                  const isBeingRedeemed = isRedeeming === reward.id;
                  const isSubReward = reward.rewardType === "FREE_SUBSCRIPTION";
                  const hasActiveSub = Boolean(loyaltyData.hasActiveSubscription);

                  // Anti-stacking rule for subscriptions
                  const isBlockedByActiveSub = isSubReward && hasActiveSub;

                  return (
                    <div
                      key={reward.id}
                      className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800/80 flex flex-col justify-between space-y-3 hover:border-zinc-700/60 transition-colors"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-zinc-100">{reward.name}</span>
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/20">
                            {reward.costPoints} Pts
                          </span>
                        </div>
                        {reward.description && (
                          <p className="text-[11px] text-zinc-400 leading-relaxed">
                            {reward.description}
                          </p>
                        )}
                        {reward.instructions && reward.rewardType === "CUSTOM" && (
                          <p className="text-[10px] text-zinc-500 italic">
                            Fulfillment: {reward.instructions}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <button
                          onClick={() => handleRedeemReward(reward.id, reward.name)}
                          disabled={!canAfford || Boolean(isRedeeming) || isBlockedByActiveSub}
                          className={`w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                            isBlockedByActiveSub
                              ? "bg-zinc-800/40 text-zinc-500 border border-zinc-800 cursor-not-allowed"
                              : canAfford
                              ? "bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 cursor-pointer"
                              : "bg-zinc-800/40 text-zinc-500 border border-zinc-800 cursor-not-allowed"
                          }`}
                        >
                          {isBeingRedeemed ? (
                            <span className="w-3.5 h-3.5 border-2 border-amber-300/40 border-t-amber-300 rounded-full animate-spin" />
                          ) : isBlockedByActiveSub ? (
                            <span>Available after current subscription expires</span>
                          ) : canAfford ? (
                            <>
                              <Gift className="w-3.5 h-3.5" />
                              <span>Redeem Reward</span>
                            </>
                          ) : (
                            <span>Need {reward.costPoints - userPoints} more pts</span>
                          )}
                        </button>

                        {isBlockedByActiveSub && loyaltyData.activeSubscriptionExpiresAt && (
                          <p className="text-[10px] text-zinc-500 text-center">
                            Your active subscription expires on{" "}
                            <span className="font-mono text-zinc-400">
                              {new Date(loyaltyData.activeSubscriptionExpiresAt).toLocaleDateString()}
                            </span>
                            . Subscriptions cannot be stacked.
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Edclipse Wallet & Transaction History */}
        <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-800/80">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                  <span>Edclipse Wallet &amp; Balance</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-mono">
                    {walletData?.walletBalanceFormatted || "$0.00"}
                  </span>
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Stored funds you can use to purchase courses directly or activate platform memberships.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-zinc-400">Available:</span>
              <span className="text-lg font-extrabold text-emerald-400 font-mono">
                {walletData?.walletBalanceFormatted || "$0.00"}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-zinc-950/60 border border-zinc-800/80 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
                <BookOpen className="w-4 h-4 text-violet-400" />
                <span>Buy Individual Courses</span>
              </div>
              <p className="text-[11px] text-zinc-400">
                On any course page, click <strong>&quot;Buy with Balance&quot;</strong> to gain paid access without touching your subscription free course allowance.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-950/60 border border-zinc-800/80 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
                <Zap className="w-4 h-4 text-amber-400" />
                <span>Activate Memberships</span>
              </div>
              <p className="text-[11px] text-zinc-400">
                When your subscription expires, activate new membership plans instantly using your stored balance below.
              </p>
            </div>
          </div>

          {/* Wallet Transaction Ledger */}
          <div className="space-y-2 pt-2">
            <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider block">
              Recent Wallet Transactions
            </span>

            {(!walletData?.transactions || walletData.transactions.length === 0) ? (
              <p className="text-xs text-zinc-500 italic py-2">
                No wallet transactions recorded yet. Contact an administrator to add funds to your wallet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-950 text-zinc-400 font-mono text-[10px] uppercase">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Type</th>
                      <th className="py-2.5 px-3">Description</th>
                      <th className="py-2.5 px-3 font-right">Amount</th>
                      <th className="py-2.5 px-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {walletData.transactions.slice(0, 10).map((tx) => (
                      <tr key={tx.id} className="hover:bg-zinc-900/40">
                        <td className="py-2.5 px-3 font-mono text-zinc-400 text-[11px]">
                          {new Date(tx.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-zinc-800 text-zinc-300 border border-zinc-700">
                            {tx.type}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-zinc-300 max-w-xs truncate">
                          {tx.description || tx.source}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold">
                          <span className={tx.amountMinor >= 0 ? "text-emerald-400" : "text-rose-400"}>
                            {tx.amountMinor >= 0 ? "+" : ""}${(tx.amountMinor / 100).toFixed(2)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[10px] text-zinc-400">
                          {tx.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Membership Subscription / Renewal Options */}
        {(!membership?.isActive || !user?.activeSubscription) && availableOffers.length > 0 && (
          <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-violet-400" />
                  <span>Choose a Membership Plan</span>
                </h3>
                <p className="text-xs text-zinc-400">
                  Select a subscription plan to unlock course allowances and full catalog access.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              {availableOffers.map((offer) => {
                const isSubbingThis = isSubscribing === offer.id;
                const isPurchasingWalletThis = isPurchasingOfferWithWallet === offer.id;
                const totalAllowed = offer.baseAllowance + offer.bonusAllowance;
                const priceDollars = (offer.priceMinor || 0) / 100;
                const walletBalance = walletData?.walletBalanceMinor ?? 0;
                const canAffordWithWallet = offer.priceMinor > 0 && walletBalance >= offer.priceMinor;

                return (
                  <div
                    key={offer.id}
                    className="p-5 rounded-xl bg-zinc-950/70 border border-zinc-800 hover:border-violet-500/40 transition-all flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-zinc-100">{offer.name}</span>
                        {offer.badge && (
                          <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-400 border border-violet-500/30">
                            {offer.badge}
                          </span>
                        )}
                      </div>

                      {offer.studentDescription && (
                        <p className="text-xs text-zinc-400 leading-relaxed">
                          {offer.studentDescription}
                        </p>
                      )}

                      <div className="pt-2 border-t border-zinc-800/60 grid grid-cols-3 gap-2 text-[11px] text-zinc-400 font-mono">
                        <div>
                          <span className="text-zinc-500 block text-[10px] uppercase">Price</span>
                          <span className="text-emerald-400 font-bold">
                            {offer.priceMinor === 0 ? "Free" : `$${priceDollars.toFixed(2)}`}
                          </span>
                        </div>
                        <div>
                          <span className="text-zinc-500 block text-[10px] uppercase">Duration</span>
                          <span>{offer.durationDays} Days</span>
                        </div>
                        <div>
                          <span className="text-zinc-500 block text-[10px] uppercase">Allowance</span>
                          <span>{totalAllowed} Courses</span>
                        </div>
                      </div>

                      {offer.bonusLoyaltyPoints > 0 && (
                        <div className="text-[11px] text-amber-300 font-medium flex items-center gap-1">
                          <Award className="w-3 h-3 text-amber-400" />
                          <span>Includes +{offer.bonusLoyaltyPoints} Bonus Loyalty Points</span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      {offer.priceMinor > 0 && canAffordWithWallet && (
                        <button
                          onClick={() => handlePurchaseOfferWithWallet(offer.id, offer.name)}
                          disabled={Boolean(isPurchasingWalletThis || isSubscribing)}
                          className="w-full py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-md shadow-emerald-600/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {isPurchasingWalletThis ? (
                            <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          ) : (
                            <>
                              <Wallet className="w-3.5 h-3.5" />
                              <span>Pay with Wallet (${priceDollars.toFixed(2)})</span>
                            </>
                          )}
                        </button>
                      )}

                      <button
                        onClick={() => handleSubscribeOffer(offer.id, offer.name)}
                        disabled={Boolean(isSubscribing || isPurchasingWalletThis)}
                        className={`w-full py-2.5 px-3 rounded-xl text-xs font-semibold shadow-md transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          offer.priceMinor > 0 && canAffordWithWallet
                            ? "bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700"
                            : "bg-violet-600 hover:bg-violet-500 text-white shadow-violet-600/20"
                        }`}
                      >
                        {isSubbingThis ? (
                          <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                          <>
                            <span>
                              {offer.priceMinor === 0
                                ? `Activate ${offer.name} (Free)`
                                : `Activate ${offer.name}`}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>

                      {offer.priceMinor > 0 && !canAffordWithWallet && (
                        <p className="text-[10px] text-zinc-500 text-center">
                          Wallet balance: {walletData?.walletBalanceFormatted || "$0.00"} (Need ${(priceDollars - (walletBalance / 100)).toFixed(2)} more)
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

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
