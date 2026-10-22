"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Award,
  Gift,
  Users,
  Copy,
  Check,
  CheckCircle2,
  AlertCircle,
  Clock,
  Sparkles,
  ArrowRight,
  Shield,
  Zap,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { FeatureUnavailable } from "@/components/ui/FeatureUnavailable";

interface RewardItem {
  id: string;
  name: string;
  description?: string;
  costPoints: number;
  rewardType: string;
  value?: number;
  durationDays?: number;
  courseAllowance?: number;
  fulfillmentType?: string;
  badge?: string;
  status: string;
}

interface RedemptionItem {
  id: string;
  pointsSpent: number;
  rewardNameSnapshot: string;
  rewardTypeSnapshot: string;
  fulfillmentType: string;
  status: string;
  createdAt: string;
  fulfilledAt?: string;
}

interface ReferralItem {
  id: string;
  referredUserName: string;
  status: string;
  createdAt: string;
  rewardIssuedAt?: string;
}

export default function RewardsPage() {
  const { isFeatureEnabled } = useSiteSettings();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<any>(null);
  const [loyaltyPoints, setLoyaltyPoints] = useState(0);
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [referralLink, setReferralLink] = useState<string | null>(null);
  const [stats, setStats] = useState({
    totalReferrals: 0,
    qualifiedReferrals: 0,
    pendingReferrals: 0,
  });
  const [pointsPerReferral, setPointsPerReferral] = useState(50);
  const [rewards, setRewards] = useState<RewardItem[]>([]);
  const [redemptions, setRedemptions] = useState<RedemptionItem[]>([]);
  const [referrals, setReferrals] = useState<ReferralItem[]>([]);
  const [hasActiveSubscription, setHasActiveSubscription] = useState(false);

  // UX State
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isRedeemingId, setIsRedeemingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const fetchRewardsData = async () => {
    try {
      setLoading(true);
      const [loyaltyRes, meRes] = await Promise.all([
        fetch("/api/loyalty", { cache: "no-store" }),
        fetch("/api/auth/me", { cache: "no-store" }),
      ]);

      if (meRes.ok) {
        const meData = await meRes.json();
        setUser(meData.user || meData);
      }

      if (loyaltyRes.ok) {
        const data = await loyaltyRes.json();
        setLoyaltyPoints(data.loyaltyPoints || 0);
        setReferralCode(data.referralCode || null);
        setReferralLink(data.referralLink || null);
        if (data.stats) setStats(data.stats);
        if (data.loyaltySetting?.pointsPerQualifiedReferral) {
          setPointsPerReferral(data.loyaltySetting.pointsPerQualifiedReferral);
        }
        setRewards(data.rewards || []);
        setRedemptions(data.redemptions || []);
        setReferrals(data.referrals || []);
        setHasActiveSubscription(Boolean(data.hasActiveSubscription));
      }
    } catch (err) {
      console.error("Failed to load rewards data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRewardsData();
  }, []);

  const handleCopyLink = () => {
    if (!referralLink) return;
    navigator.clipboard.writeText(referralLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyCode = () => {
    if (!referralCode) return;
    navigator.clipboard.writeText(referralCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleRedeemReward = async (reward: RewardItem) => {
    if (loyaltyPoints < reward.costPoints) {
      setNotice({
        type: "error",
        message: `Insufficient points. You need ${reward.costPoints} points, but have ${loyaltyPoints}.`,
      });
      return;
    }

    if (reward.rewardType === "FREE_SUBSCRIPTION" && hasActiveSubscription) {
      setNotice({
        type: "error",
        message: "You currently have an active membership subscription. Subscriptions cannot be stacked.",
      });
      return;
    }

    if (!confirm(`Redeem "${reward.name}" for ${reward.costPoints} points?`)) {
      return;
    }

    try {
      setIsRedeemingId(reward.id);
      setNotice(null);

      const res = await fetch("/api/loyalty/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rewardId: reward.id }),
      });

      const data = await res.json();

      if (!res.ok) {
        setNotice({ type: "error", message: data.error || "Failed to redeem reward." });
        return;
      }

      setNotice({ type: "success", message: data.message || `Successfully redeemed ${reward.name}!` });
      await fetchRewardsData();
    } catch {
      setNotice({ type: "error", message: "Network error redeeming reward." });
    } finally {
      setIsRedeemingId(null);
    }
  };

  if (!isFeatureEnabled("feature.rewards", true)) {
    return (
      <div className="min-h-screen bg-stone-100 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 flex flex-col font-sans antialiased">
        <Navbar user={user} />
        <main className="flex-1 max-w-4xl mx-auto px-4 py-16 w-full flex items-center justify-center">
          <FeatureUnavailable
            featureName="Loyalty & Referral Rewards"
            description="The loyalty rewards and referral program is currently disabled or undergoing scheduled maintenance. Please check back later."
          />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-100 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 flex flex-col font-sans antialiased">
      <Navbar user={user} />

      <main className="flex-1 max-w-7xl xl:max-w-[1440px] 2xl:max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8 space-y-8">
        {/* Navigation Breadcrumb / Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 dark:border-[#272732] pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-zinc-400 mb-1">
              <Link href="/account" className="hover:text-zinc-200 transition-colors">
                Account
              </Link>
              <span>/</span>
              <span className="text-amber-400 font-medium">Rewards &amp; Referrals</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-zinc-100 flex items-center gap-2.5">
              <Award className="w-6 h-6 text-amber-400" />
              <span>Loyalty &amp; Referral Rewards</span>
            </h1>
          </div>

          {/* Quick Subpage Navigation */}
          <div className="flex items-center gap-1.5 bg-stone-200/80 dark:bg-stone-900/80 p-1 rounded-xl border border-stone-300 dark:border-stone-800 text-xs font-medium max-w-full overflow-x-auto no-scrollbar">
            <Link
              href="/account"
              className="px-3 py-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 transition-colors whitespace-nowrap"
            >
              Overview
            </Link>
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
            <span className="px-3 py-1.5 rounded-lg bg-white dark:bg-stone-800 text-amber-600 dark:text-amber-400 font-semibold shadow-xs whitespace-nowrap">
              Rewards &amp; Referrals
            </span>
            <Link
              href="/subscribe"
              className="px-3 py-1.5 rounded-lg text-violet-400 hover:text-violet-300 hover:bg-violet-950/40 transition-colors whitespace-nowrap"
            >
              Subscribe Store
            </Link>
          </div>
        </div>

        {/* Action Notice */}
        {notice && (
          <div
            className={`p-4 rounded-xl border flex items-center justify-between gap-3 text-xs animate-fade-in ${
              notice.type === "success"
                ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-300"
                : "bg-rose-950/40 border-rose-500/40 text-rose-300"
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{notice.message}</span>
            </div>
            <button
              onClick={() => setNotice(null)}
              className="text-xs opacity-75 hover:opacity-100 underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* 1. Points Balance & Referral Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Points Balance Card */}
          <div className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 sm:p-8 relative overflow-hidden shadow-sm text-stone-900 dark:text-zinc-100">
            <div className="absolute top-0 right-0 w-48 h-48 bg-amber-500/5 rounded-full blur-2xl pointer-events-none" />

            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-semibold uppercase tracking-wider text-amber-400/90 font-mono flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                Loyalty Balance
              </span>
              <button
                onClick={fetchRewardsData}
                disabled={loading}
                className="p-1.5 text-zinc-400 hover:text-zinc-200 rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
                title="Refresh points"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>

            <div className="flex items-baseline gap-2 mb-4">
              <span className="text-4xl sm:text-5xl font-black font-mono tracking-tight text-stone-900 dark:text-zinc-100">
                {loyaltyPoints}
              </span>
              <span className="text-sm font-bold text-amber-400 font-mono">PTS</span>
            </div>

            <p className="text-xs text-stone-500 dark:text-zinc-400 leading-relaxed">
              Earn +{pointsPerReferral} points whenever a friend activates an eligible platform subscription through your invite link.
            </p>
          </div>

          {/* Referral Link & Code Card */}
          <div className="md:col-span-2 bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 sm:p-7 space-y-4 flex flex-col justify-between shadow-sm text-stone-900 dark:text-zinc-100">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-violet-400" />
                  Your Referral Program
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-500/10 text-violet-300 border border-violet-500/30">
                  +{pointsPerReferral} Pts per Member
                </span>
              </div>

              {/* Referral Code & Link Box */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {/* Code */}
                <div className="bg-stone-50 dark:bg-zinc-950/80 p-3 rounded-xl border border-stone-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                  <div className="min-w-0 text-xs">
                    <span className="text-zinc-500 text-[10px] uppercase font-mono block">
                      Referral Code
                    </span>
                    <span className="font-mono font-bold text-amber-700 dark:text-amber-300 tracking-wider">
                      {referralCode || "—"}
                    </span>
                  </div>
                  <button
                    onClick={handleCopyCode}
                    className="p-1.5 bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-700 dark:text-zinc-300 rounded-lg transition-colors cursor-pointer shrink-0"
                    title="Copy code"
                  >
                    {copiedCode ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {/* Link */}
                <div className="bg-stone-50 dark:bg-zinc-950/80 p-3 rounded-xl border border-stone-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                  <div className="min-w-0 text-xs">
                    <span className="text-zinc-500 text-[10px] uppercase font-mono block">
                      Direct Invite Link
                    </span>
                    <span className="font-mono text-[11px] text-stone-800 dark:text-zinc-300 truncate block">
                      {referralLink || "—"}
                    </span>
                  </div>
                  <button
                    onClick={handleCopyLink}
                    className="p-1.5 bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-700 dark:text-zinc-300 rounded-lg transition-colors cursor-pointer shrink-0"
                    title="Copy invite link"
                  >
                    {copiedLink ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-stone-200 dark:border-zinc-800/80 text-center">
              <div>
                <span className="text-base font-bold font-mono text-stone-900 dark:text-zinc-100 block">
                  {stats.totalReferrals}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">
                  Total Invites
                </span>
              </div>
              <div>
                <span className="text-base font-bold font-mono text-emerald-400 block">
                  {stats.qualifiedReferrals}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">
                  Qualified
                </span>
              </div>
              <div>
                <span className="text-base font-bold font-mono text-amber-400 block">
                  {stats.pendingReferrals}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">
                  Pending Sub
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Rewards Catalog */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-stone-200 dark:border-zinc-800">
            <div>
              <h2 className="text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
                <Gift className="w-5 h-5 text-amber-400" />
                <span>Available Rewards Catalog</span>
              </h2>
              <p className="text-xs text-stone-500 dark:text-zinc-400">
                Redeem your earned points for platform extensions and membership packages.
              </p>
            </div>
          </div>

          {rewards.length === 0 ? (
            <div className="text-center py-12 border border-dashed border-zinc-800 rounded-2xl bg-zinc-900/30">
              <Gift className="w-10 h-10 text-zinc-600 mx-auto mb-2" />
              <p className="text-sm font-medium text-zinc-400">No active rewards available right now.</p>
              <p className="text-xs text-zinc-500 mt-1">Check back soon for new redemption offers.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {rewards.map((reward) => {
                const canAfford = loyaltyPoints >= reward.costPoints;
                const isSubscriptionReward = reward.rewardType === "FREE_SUBSCRIPTION";
                const isBlockedBySub = isSubscriptionReward && hasActiveSubscription;
                const isRedeeming = isRedeemingId === reward.id;

                return (
                  <div
                    key={reward.id}
                    className="p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] hover:border-amber-500/40 transition-all flex flex-col justify-between space-y-4 relative shadow-sm text-stone-900 dark:text-zinc-100"
                  >
                    {reward.badge && (
                      <div className="absolute -top-3 right-6">
                        <span className="px-3 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-600 text-white shadow-md shadow-amber-600/30 border border-amber-400/40">
                          {reward.badge}
                        </span>
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="text-base font-bold text-stone-900 dark:text-zinc-100">{reward.name}</h3>
                        <span className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-amber-500/10 text-amber-300 border border-amber-500/30">
                          {reward.costPoints} Pts
                        </span>
                      </div>

                      <p className="text-xs text-stone-500 dark:text-zinc-400 leading-relaxed">
                        {reward.description || "Platform access reward unlockable with points."}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-stone-200 dark:border-zinc-800/80">
                      <button
                        type="button"
                        onClick={() => handleRedeemReward(reward)}
                        disabled={!canAfford || isBlockedBySub || isRedeeming}
                        className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                          !canAfford
                            ? "bg-zinc-800/60 text-zinc-500 border border-zinc-800 cursor-not-allowed"
                            : isBlockedBySub
                            ? "bg-zinc-800/60 text-amber-500/70 border border-zinc-800 cursor-not-allowed"
                            : "bg-amber-600 hover:bg-amber-500 text-white shadow-lg shadow-amber-600/20 active:scale-98 cursor-pointer"
                        }`}
                        title={
                          !canAfford
                            ? `Requires ${reward.costPoints - loyaltyPoints} more points`
                            : isBlockedBySub
                            ? "Cannot redeem free subscription while holding active membership"
                            : "Redeem reward"
                        }
                      >
                        {isRedeeming ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>Redeeming...</span>
                          </>
                        ) : !canAfford ? (
                          <span>Insufficient Points</span>
                        ) : isBlockedBySub ? (
                          <span>Active Subscription Exists</span>
                        ) : (
                          <>
                            <Gift className="w-3.5 h-3.5" />
                            <span>Redeem ({reward.costPoints} Pts)</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. Past Redemptions History */}
        <div className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 space-y-4 shadow-sm text-stone-900 dark:text-zinc-100">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
                <span>Redemption History</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 border border-stone-200 dark:border-zinc-700 font-mono">
                  {redemptions.length}
                </span>
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Audit trail of rewards redeemed from your loyalty account.
              </p>
            </div>
          </div>

          {redemptions.length === 0 ? (
            <div className="text-center py-8 border border-dashed border-zinc-800 rounded-xl">
              <p className="text-xs text-zinc-500">No reward redemptions on record.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-zinc-800 text-stone-500 dark:text-zinc-400 font-mono uppercase text-[10px]">
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Reward</th>
                    <th className="py-3 px-3">Points Spent</th>
                    <th className="py-3 px-3">Fulfillment</th>
                    <th className="py-3 px-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-zinc-800/60 font-sans">
                  {redemptions.map((red) => (
                    <tr key={red.id} className="hover:bg-stone-50 dark:hover:bg-zinc-800/30 transition-colors">
                      <td className="py-3 px-3 text-zinc-400 font-mono text-[11px] whitespace-nowrap">
                        {new Date(red.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-3 font-semibold text-stone-900 dark:text-zinc-200">
                        {red.rewardNameSnapshot}
                      </td>
                      <td className="py-3 px-3 font-mono font-bold text-amber-400">
                        -{red.pointsSpent} Pts
                      </td>
                      <td className="py-3 px-3 text-zinc-400 font-mono text-[11px]">
                        {red.fulfillmentType}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold font-mono ${
                            red.status === "FULFILLED"
                              ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                              : "bg-amber-500/10 text-amber-400 border border-amber-500/30"
                          }`}
                        >
                          {red.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 4. Friends Referred Table */}
        <div className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 space-y-4 shadow-sm text-stone-900 dark:text-zinc-100">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
                <span>Referred Students</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 border border-stone-200 dark:border-zinc-700 font-mono">
                  {referrals.length}
                </span>
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Students registered using your personal referral link.
              </p>
            </div>
          </div>

          {referrals.length === 0 ? (
            <div className="text-center py-8 border border-dashed border-zinc-800 rounded-xl">
              <p className="text-xs text-zinc-500">
                You haven't referred any students yet. Share your invite link to start earning points!
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-zinc-800 text-stone-500 dark:text-zinc-400 font-mono uppercase text-[10px]">
                    <th className="py-3 px-3">Student</th>
                    <th className="py-3 px-3">Registered Date</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Reward Awarded</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-zinc-800/60 font-sans">
                  {referrals.map((ref) => (
                    <tr key={ref.id} className="hover:bg-stone-50 dark:hover:bg-zinc-800/30 transition-colors">
                      <td className="py-3 px-3 font-semibold text-stone-900 dark:text-zinc-200">
                        {ref.referredUserName}
                      </td>
                      <td className="py-3 px-3 text-zinc-400 font-mono text-[11px] whitespace-nowrap">
                        {new Date(ref.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold font-mono ${
                            ref.status === "QUALIFIED" || ref.status === "REWARDED"
                              ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                              : "bg-amber-500/10 text-amber-400 border border-amber-500/30"
                          }`}
                        >
                          {ref.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right text-zinc-400 font-mono text-[11px] whitespace-nowrap">
                        {ref.rewardIssuedAt
                          ? new Date(ref.rewardIssuedAt).toLocaleDateString()
                          : "Pending Subscription"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
