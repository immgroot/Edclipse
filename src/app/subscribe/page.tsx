"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import {
  Sparkles,
  Zap,
  CheckCircle2,
  Clock,
  Wallet,
  ArrowRight,
  ExternalLink,
  MessageSquare,
  Copy,
  Check,
  Shield,
  Layers,
  HelpCircle,
  AlertCircle,
  CreditCard,
  Gift,
  Film,
  Award,
  ChevronDown,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { AccountNav } from "@/components/account/AccountNav";
import { formatMoney } from "@/lib/payments/regional";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { FeatureUnavailable } from "@/components/ui/FeatureUnavailable";
import { ConfirmModal } from "@/components/commerce/ConfirmModal";
import { CheckoutModal } from "@/components/commerce/CheckoutModal";
import { getTierPresentation } from "@/lib/tier-presentation";
import { emitPlatformStateSync, usePlatformStateSync } from "@/lib/state-sync";

interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  walletCurrency?: string;
  pricingRegion?: string;
  membership?: {
    type: string;
    isActive: boolean;
    isUnlimited: boolean;
    startedAt: string | null;
    expiresAt: string | null;
    daysRemaining: number;
  };
  activeSubscription?: {
    id: string;
    tierId?: string | null;
    tierName?: string | null;
    tierSlug?: string | null;
    offerName: string;
    durationDays: number;
    totalAllowance: number;
    startedAt: string;
    expiresAt: string;
  } | null;
  freeCourseAllowance?: {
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
}

interface MembershipTierOption {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  priceMinor: number;
  currency: string;
  formattedPrice?: string;
  durationDays: number;
  courseAllowance: number;
  initialAllowance?: number;
  renewalAllowance?: number;
  isUnlimited: boolean;
  benefits: string[];
  displayOrder: number;
  isActive: boolean;
  isFeatured: boolean;
  badgeText: string | null;
}

interface SiteSettingsData {
  discordSupportUrl: string;
  paymentInstructions: string;
  paymentTicketInstructions: string;
}

export default function SubscribePage() {
  const router = useRouter();
  const { isFeatureEnabled } = useSiteSettings();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [tiers, setTiers] = useState<MembershipTierOption[]>([]);
  const [walletBalanceMinor, setWalletBalanceMinor] = useState<number>(0);
  const [walletCurrency, setWalletCurrency] = useState<string | null>(null);
  const [pricingRegion, setPricingRegion] = useState<string>("GLOBAL");
  const [selectedCurrency, setSelectedCurrency] = useState<"USD" | "PKR" | "INR">("USD");
  const [siteSettings, setSiteSettings] = useState<SiteSettingsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [comparisonMatrix, setComparisonMatrix] = useState<{
    columns: Array<{
      id: string;
      name: string;
      slug: string;
      isFreeTier: boolean;
      accessMode?: string;
      isCurrentPlan?: boolean;
      priceFormatted?: string;
    }>;
    rows: Array<{
      id: string;
      featureName: string;
      isFactual: boolean;
      freeTierValue: string;
      tierValues: Record<string, string>;
    }>;
  } | null>(null);

  // Purchasing states
  const [isPurchasingTier, setIsPurchasingTier] = useState<string | null>(null);
  const [confirmingTier, setConfirmingTier] = useState<MembershipTierOption | null>(null);
  const [checkoutTier, setCheckoutTier] = useState<MembershipTierOption | null>(null);
  const [orderConfirmation, setOrderConfirmation] = useState<any | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState(false);
  const [actionNotice, setActionNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [resumableCheckout, setResumableCheckout] = useState<{
    tier: MembershipTierOption;
    shortfallMinor?: number;
  } | null>(null);

  const loadData = async () => {
    try {
      const [meRes, tiersRes, walletRes, settingsRes, compRes] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }),
        fetch("/api/membership/tiers", { cache: "no-store" }),
        fetch("/api/wallet", { cache: "no-store" }),
        fetch("/api/settings/public", { cache: "no-store" }),
        fetch("/api/membership-comparison", { cache: "no-store" }).catch(() => null),
      ]);

      if (meRes.ok) {
        const meJson = await meRes.json();
        setUser(meJson.user || null);
      }

      let loadedTiers: MembershipTierOption[] = [];
      if (tiersRes.ok) {
        const tiersJson = await tiersRes.json();
        loadedTiers = tiersJson.tiers || [];
        setTiers(loadedTiers);
        const resolvedCurr = String(
          tiersJson.selectedCurrency || tiersJson.defaultCurrency || loadedTiers[0]?.currency || "USD"
        ).toUpperCase();
        if (resolvedCurr === "USD" || resolvedCurr === "PKR" || resolvedCurr === "INR") {
          setSelectedCurrency(resolvedCurr);
        }
        if (tiersJson.pricingRegion) {
          setPricingRegion(tiersJson.pricingRegion);
        }
      }

      let currentBal = 0;
      if (walletRes.ok) {
        const walletJson = await walletRes.json();
        currentBal = walletJson.walletBalanceMinor ?? walletJson.balanceMinor ?? 0;
        setWalletBalanceMinor(currentBal);
        if (typeof walletJson.currency === "string" && walletJson.currency.trim()) {
          setWalletCurrency(walletJson.currency.trim().toUpperCase());
        }
      }

      // Check if user funded their wallet for an interrupted checkout
      if (typeof window !== "undefined") {
        try {
          const raw = sessionStorage.getItem("edclipse_pending_checkout");
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.item && parsed.item.purpose === "SUBSCRIPTION_PURCHASE") {
              const matchingTier = loadedTiers.find(
                (t) => t.id === parsed.item.tierId || t.slug === parsed.item.tierSlug
              );
              if (matchingTier && currentBal >= matchingTier.priceMinor) {
                setResumableCheckout({
                  tier: matchingTier,
                  shortfallMinor: parsed.shortfallMinor,
                });
              }
            }
          }
        } catch {
          // ignore
        }
      }

      if (settingsRes.ok) {
        const settingsJson = await settingsRes.json();
        setSiteSettings(settingsJson.settings || null);
      }

      if (compRes && compRes.ok) {
        const compJson = await compRes.json();
        if (compJson.matrix) {
          setComparisonMatrix(compJson.matrix);
        }
      }
    } catch (err) {
      console.error("Failed to load subscription data:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Hook into platform state sync: reload subscription state if mutated in another tab
  usePlatformStateSync((_event) => {
    loadData();
  });

  const executeSubscribeWithWallet = async (tier: MembershipTierOption) => {
    setIsPurchasingTier(tier.id);
    setActionNotice(null);

    try {
      const res = await fetch("/api/membership/purchase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tierId: tier.id }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setActionNotice({
          type: "error",
          text: data.error || "Failed to complete subscription purchase.",
        });
        setConfirmingTier(null);
        return;
      }

      setConfirmingTier(null);
      if (typeof window !== "undefined") {
        sessionStorage.removeItem("edclipse_pending_checkout");
      }
      setResumableCheckout(null);

      // Success confirmation
      setOrderConfirmation({
        orderNumber: data.receiptNumber,
        planName: tier.name,
        amountFormatted: tier.formattedPrice || formatMoney({ amountMinor: tier.priceMinor, currency: tier.currency }),
        durationDays: tier.durationDays,
        allowance: tier.isUnlimited ? "Unlimited" : `${tier.courseAllowance} Courses`,
        paymentMethod: "EDCLIPSE WALLET",
      });

      // Emit platform state sync to update Navbar, courses, and homepage across tabs
      emitPlatformStateSync("MEMBERSHIP_MUTATED", { tierId: tier.id });

      // Refresh balances
      await loadData();
    } catch {
      setActionNotice({
        type: "error",
        text: "Connection interrupted. Please verify your connection and try again.",
      });
      setConfirmingTier(null);
    } finally {
      setIsPurchasingTier(null);
    }
  };

  const handleSubscribeWithWallet = (tier: MembershipTierOption) => {
    if (!user) {
      router.push(`/login?redirect=${encodeURIComponent("/subscribe")}`);
      return;
    }

    if (walletBalanceMinor < tier.priceMinor) {
      if (typeof window !== "undefined") {
        sessionStorage.setItem(
          "edclipse_pending_checkout",
          JSON.stringify({
            item: {
              title: `${tier.name} Membership`,
              priceMinor: tier.priceMinor,
              currency: tier.currency,
              purpose: "SUBSCRIPTION_PURCHASE",
              tierId: tier.id,
              tierSlug: tier.slug,
            },
            shortfallMinor: tier.priceMinor - walletBalanceMinor,
            returnUrl: "/subscribe",
            timestamp: Date.now(),
          })
        );
      }
      router.push(`/wallet?needed=${tier.priceMinor - walletBalanceMinor}&plan=${encodeURIComponent(tier.slug)}&returnUrl=${encodeURIComponent("/subscribe")}`);
      return;
    }

    setConfirmingTier(tier);
  };

  const handleOpenCheckout = (tier: MembershipTierOption) => {
    if (!user) {
      router.push(`/login?redirect=${encodeURIComponent("/subscribe")}`);
      return;
    }
    setCheckoutTier(tier);
  };

  const handleCopyOrderId = (orderNum: string) => {
    navigator.clipboard.writeText(orderNum);
    setCopiedOrderId(true);
    setTimeout(() => setCopiedOrderId(false), 2000);
  };

  const hasActiveMembership = Boolean(user?.membership?.isActive);
  const isTrialActive = Boolean(user?.trial?.isActive);
  const remainingAllowance = user?.freeCourseAllowance?.remaining ?? 0;
  const totalAllowance = user?.freeCourseAllowance?.total ?? 0;

  // Authoritative Single Current Plan Resolver
  const isTierCurrentPlan = (candidate: string | { id: string; name: string; slug?: string; isUnlimited?: boolean }): boolean => {
    if (!user?.membership?.isActive) return false;
    const cId = typeof candidate === "string" ? candidate : candidate.id;
    const tierObj = tiers.find((t) => t.id === cId) || (typeof candidate !== "string" ? candidate : null);
    if (!tierObj) return false;

    // 1. Direct match on tierId from active subscription
    if (user.activeSubscription?.tierId && user.activeSubscription.tierId === tierObj.id) {
      return true;
    }

    // 2. Direct match on tier name, offer name, or slug
    const activeName = (user.activeSubscription?.tierName || user.activeSubscription?.offerName || "").toLowerCase().trim();
    const activeSlug = (user.activeSubscription?.tierSlug || "").toLowerCase().trim();
    const candName = tierObj.name.toLowerCase().trim();
    const candSlug = (tierObj.slug || "").toLowerCase().trim();

    if (activeName && (activeName === candName || activeName.includes(candName) || candName.includes(activeName))) {
      return true;
    }
    if (activeSlug && candSlug && activeSlug === candSlug) {
      return true;
    }

    // 3. Unlimited lifetime fallback
    if (user.membership?.isUnlimited) {
      return Boolean(tierObj.isUnlimited);
    }

    return false;
  };

  const activeCurrentTier = hasActiveMembership ? tiers.find((t) => isTierCurrentPlan(t)) || null : null;

  if (!isFeatureEnabled("feature.subscriptions", true)) {
    return (
      <div className="min-h-screen bg-stone-50 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 flex flex-col">
        <Navbar user={user as any} />
        <main className="flex-1 max-w-4xl mx-auto px-4 py-16 w-full flex items-center justify-center">
          <FeatureUnavailable
            featureName="Subscriptions & Memberships"
            description="Membership tiers and subscription plans are currently disabled or undergoing scheduled maintenance. Please check back later."
          />
        </main>
      </div>
    );
  }

  // Authoritative region hierarchy: User's stored account region always takes precedence
  const effectiveRegion =
    user?.pricingRegion
      ? user.pricingRegion
      : pricingRegion ||
        (selectedCurrency === "PKR" ? "PK" : selectedCurrency === "INR" ? "IN" : "GLOBAL");

  const regionDisplayLabel =
    effectiveRegion === "PK"
      ? "Pakistan Residency (PKR ₨)"
      : effectiveRegion === "IN"
      ? "India Residency (INR ₹)"
      : "Global Residency (USD $)";

  return (
    <div className="min-h-screen bg-stone-50 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 flex flex-col transition-colors">
      <Navbar user={user as any} />

      <main className="flex-1 max-w-7xl xl:max-w-[1440px] 2xl:max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-10 sm:py-16 space-y-16">
        {user && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-200 dark:border-[#272732]">
            <div className="flex items-center gap-2 text-xs font-mono text-stone-500 dark:text-zinc-400">
              <Link href="/account" className="hover:text-violet-600 dark:hover:text-violet-400 transition-colors">
                Account
              </Link>
              <span>/</span>
              <span className="text-violet-600 dark:text-violet-400 font-medium">Memberships</span>
            </div>
            <AccountNav activeTab="memberships" />
          </div>
        )}
        {/* Hero Section */}
        <div className="text-center space-y-4 max-w-3xl mx-auto animate-fade-in">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-violet-100 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-700/50 text-xs font-mono font-medium text-violet-800 dark:text-violet-300 shadow-sm">
            <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
            <span>EDCLIPSE MEMBERSHIP TIERS</span>
          </div>
          <h1 className="text-4xl sm:text-5xl font-black tracking-tight text-stone-900 dark:text-white leading-tight">
            Accelerate Your Technical Career
          </h1>
          <p className="text-base sm:text-lg text-stone-600 dark:text-zinc-400 leading-relaxed">
            Gain transparent, high-performance access to full-length security, development, and engineering tracks with zero recurring traps or surprise billings.
          </p>
        </div>

        {/* Funded Wallet Interrupted Checkout Recovery Prompt */}
        {resumableCheckout && (
          <div className="p-5 sm:p-6 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-500/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xl shadow-emerald-950/10 animate-fade-in">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-400 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>Wallet Funded! Ready to Complete {resumableCheckout.tier.name}</span>
              </div>
              <p className="text-xs text-stone-700 dark:text-zinc-300 max-w-2xl leading-relaxed">
                Your wallet balance has been topped up ({formatMoney({ amountMinor: walletBalanceMinor, currency: walletCurrency || "USD" })}).
                You can now complete your subscription to{" "}
                <strong className="text-stone-900 dark:text-white font-semibold">{resumableCheckout.tier.name}</strong> ({resumableCheckout.tier.formattedPrice || formatMoney({ amountMinor: resumableCheckout.tier.priceMinor, currency: resumableCheckout.tier.currency })}).
                Explicit confirmation is required before any wallet funds are deducted.
              </p>
            </div>
            <div className="flex items-center gap-2.5 w-full sm:w-auto shrink-0">
              <button
                type="button"
                onClick={() => setConfirmingTier(resumableCheckout.tier)}
                className="btn-specular px-4 py-2.5 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/30 transition-all cursor-pointer w-full sm:w-auto"
              >
                <span>Review &amp; Confirm Purchase</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== "undefined") {
                    sessionStorage.removeItem("edclipse_pending_checkout");
                  }
                  setResumableCheckout(null);
                }}
                className="p-2.5 rounded-xl text-stone-500 dark:text-zinc-400 hover:text-stone-800 dark:hover:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 text-xs transition-colors cursor-pointer"
                title="Dismiss"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Action Notice */}
        {actionNotice && (
          <div
            className={`p-4 rounded-xl border flex items-center justify-between gap-3 text-sm animate-fade-in ${
              actionNotice.type === "success"
                ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300"
                : "bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-300"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {actionNotice.type === "success" ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
              )}
              <span>{actionNotice.text}</span>
            </div>
            <button
              onClick={() => setActionNotice(null)}
              className="text-xs opacity-75 hover:opacity-100 underline shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* User Status Bar & Wallet Balance */}
        {isLoading ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] space-y-4 animate-pulse">
              <div className="h-4 w-40 bg-stone-200 dark:bg-zinc-800 rounded" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className="space-y-2">
                  <div className="h-3 w-20 bg-stone-200 dark:bg-zinc-800 rounded" />
                  <div className="h-6 w-32 bg-stone-200 dark:bg-zinc-800 rounded" />
                </div>
                <div className="space-y-2">
                  <div className="h-3 w-32 bg-stone-200 dark:bg-zinc-800 rounded" />
                  <div className="h-6 w-24 bg-stone-200 dark:bg-zinc-800 rounded" />
                </div>
              </div>
            </div>
            <div className="p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] space-y-4 animate-pulse">
              <div className="h-4 w-28 bg-stone-200 dark:bg-zinc-800 rounded" />
              <div className="h-8 w-36 bg-stone-200 dark:bg-zinc-800 rounded mt-4" />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Access Status Card */}
            <div className="lg:col-span-2 p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-[#1f1f2e]">
                <span className="text-xs uppercase font-mono tracking-wider text-stone-500 dark:text-zinc-400 font-semibold">
                  Your Current Access Tier
                </span>
                {hasActiveMembership ? (
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-violet-100 dark:bg-violet-500/20 text-violet-800 dark:text-violet-300 border border-violet-200 dark:border-violet-500/40 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                    <span>MEMBERSHIP ACTIVE • {user?.membership?.daysRemaining}d remaining</span>
                  </span>
                ) : isTrialActive ? (
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/40 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>FREE TRIAL ACTIVE</span>
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-full text-xs font-medium bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-400 border border-stone-200 dark:border-zinc-700">
                    FREE TIER
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <p className="text-xs text-stone-500 dark:text-zinc-500 font-medium">Status &amp; Plan</p>
                  <h3 className="text-lg font-bold text-stone-900 dark:text-zinc-100 mt-0.5">
                    {hasActiveMembership
                      ? user?.activeSubscription?.offerName || "Standard Membership"
                      : isTrialActive
                      ? "Course Free Trial"
                      : "Free Tier"}
                  </h3>
                  <p className="text-xs text-stone-600 dark:text-zinc-400 mt-1 leading-relaxed">
                    {hasActiveMembership
                      ? `Active through ${new Date(user!.membership!.expiresAt!).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`
                      : isTrialActive
                      ? "Full access to your selected trial course."
                      : "Select a membership tier below to unlock full course catalogs and video playback."}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-stone-500 dark:text-zinc-500 font-medium">Course Selection Allowance</p>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                      {user?.freeCourseAllowance?.isUnlimited ? "Unlimited" : remainingAllowance}
                    </span>
                    {!user?.freeCourseAllowance?.isUnlimited && (
                      <span className="text-xs text-stone-500 dark:text-zinc-400">
                        of {totalAllowance} slots remaining
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-600 dark:text-zinc-400 mt-1">
                    Enrolling in a course unlocks all its lectures, materials, notes, and progress.
                  </p>
                </div>
              </div>
            </div>

            {/* Student Wallet Card */}
            <div className="p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-[#1f1f2e]">
                  <span className="text-xs uppercase font-mono tracking-wider text-stone-500 dark:text-zinc-400 font-semibold">
                    Student Wallet
                  </span>
                  <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                </div>

                <div className="mt-4">
                  <span className="text-xs text-stone-500 dark:text-zinc-500 font-medium">Available Balance</span>
                  <div className="text-3xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                    {formatMoney({
                      amountMinor: walletBalanceMinor,
                      currency: walletCurrency || user?.walletCurrency || (user?.pricingRegion === "PK" ? "PKR" : user?.pricingRegion === "IN" ? "INR" : "USD"),
                      showFree: false,
                    })}
                  </div>
                  <p className="text-xs text-stone-600 dark:text-zinc-400 mt-1.5 leading-relaxed">
                    Wallet funds enable instant 1-click tier activation without waiting for manual invoice verification.
                  </p>
                </div>
              </div>

              <Link
                href="/wallet"
                className="w-full py-2.5 px-3 text-center rounded-xl bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-800 dark:text-zinc-200 border border-stone-200 dark:border-zinc-700 text-xs font-semibold transition-colors flex items-center justify-center gap-2"
              >
                <CreditCard className="w-3.5 h-3.5 text-stone-500 dark:text-zinc-400" />
                <span>Top Up / Manage Wallet</span>
              </Link>
            </div>
          </div>
        )}

        {/* Dynamic Membership Tiers Grid */}
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-stone-200 dark:border-zinc-800">
            <div className="text-center sm:text-left">
              <h2 className="text-2xl font-bold text-stone-900 dark:text-white">Select Your Membership Plan</h2>
              <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5">
                Choose the access tier that matches your learning pace. Plans never auto-renew.
              </p>
            </div>
            {/* Authoritative Regional Residency Badge — Permanent Billing Assignment (No Currency Switcher) */}
            <div className="flex items-center justify-center sm:justify-end gap-2">
              <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border border-stone-200 dark:border-[#272732] bg-white dark:bg-[#12121a] text-xs font-semibold text-stone-800 dark:text-zinc-200 shadow-xs">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>{regionDisplayLabel}</span>
              </span>
            </div>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-96 rounded-2xl bg-stone-100 dark:bg-zinc-900/40 border border-stone-200 dark:border-zinc-800 animate-pulse" />
              ))}
            </div>
          ) : tiers.length === 0 ? (
            <div className="p-12 rounded-2xl bg-white dark:bg-zinc-900/40 border border-stone-200 dark:border-zinc-800 text-center space-y-3">
              <Layers className="w-10 h-10 text-stone-400 dark:text-zinc-600 mx-auto" />
              <h3 className="text-base font-semibold text-stone-800 dark:text-zinc-300">No active plans configured</h3>
              <p className="text-xs text-stone-500 dark:text-zinc-500 max-w-md mx-auto">
                Our team is currently updating plan pricing. Please check back shortly or contact support.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
              {tiers.map((tier) => {
                const isCurrentActive = isTierCurrentPlan(tier);
                const isLowerTier = Boolean(activeCurrentTier && tier.priceMinor < activeCurrentTier.priceMinor);
                const isHigherTier = Boolean(activeCurrentTier && tier.priceMinor > activeCurrentTier.priceMinor);
                const isFeatured = tier.isFeatured && !isCurrentActive;
                const canAfford = walletBalanceMinor >= tier.priceMinor;
                const isSubmitting = isPurchasingTier === tier.id;

                return (
                  <div
                    key={tier.id}
                    className={`relative flex flex-col justify-between p-6 sm:p-7 rounded-2xl transition-all shadow-xl group ${
                      isCurrentActive
                        ? "bg-gradient-to-b from-emerald-50/50 via-white to-white dark:from-emerald-950/40 dark:via-[#12121a] dark:to-[#12121a] border-2 border-emerald-500/80 shadow-emerald-950/20 scale-[1.02]"
                        : isFeatured
                        ? "bg-gradient-to-b from-violet-50/50 via-white to-white dark:from-violet-950/40 dark:via-[#12121a] dark:to-[#12121a] border-2 border-violet-500/80 shadow-violet-950/30 scale-[1.02]"
                        : "bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] hover:border-violet-300 dark:hover:border-zinc-700"
                    }`}
                  >
                    {/* Badge */}
                    {isCurrentActive ? (
                      <div className="absolute -top-3.5 right-6">
                        <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider shadow-md bg-emerald-600 text-white shadow-emerald-600/30 border border-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-white" />
                          <span>CURRENT PLAN</span>
                        </span>
                      </div>
                    ) : tier.badgeText ? (
                      <div className="absolute -top-3.5 right-6">
                        <span
                          className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider shadow-md ${
                            isFeatured
                              ? "bg-violet-600 text-white shadow-violet-600/30 border border-violet-400"
                              : "bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 border border-stone-200 dark:border-zinc-700"
                          }`}
                        >
                          {tier.badgeText}
                        </span>
                      </div>
                    ) : null}

                    <div className="space-y-5">
                      <div>
                        {(() => {
                          const presentation = getTierPresentation({
                            name: tier.name,
                            slug: tier.slug,
                            badgeText: tier.badgeText,
                          });
                          return (
                            <h3 className="text-xl font-bold text-stone-900 dark:text-white group-hover:text-violet-600 dark:group-hover:text-violet-300 transition-colors flex items-center gap-2">
                              <span>{presentation.icon}</span>
                              <span>{presentation.cleanName}</span>
                            </h3>
                          );
                        })()}
                        <p className="text-xs text-stone-600 dark:text-zinc-400 mt-1.5 leading-relaxed min-h-[36px]">
                          {tier.description || "Comprehensive access to technical curriculum tracks."}
                        </p>
                      </div>

                      {/* Pricing Display */}
                      <div className="pt-2 pb-1">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-3xl sm:text-4xl font-black font-mono text-stone-900 dark:text-white">
                            {tier.formattedPrice || formatMoney({ amountMinor: tier.priceMinor, currency: tier.currency })}
                          </span>
                          <span className="text-xs text-stone-500 dark:text-zinc-400 font-medium font-mono">
                            / {tier.durationDays} Days
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-500 dark:text-zinc-500 mt-1">One-time payment • No auto-renewal</p>
                      </div>

                      {/* Benefits Checklist */}
                      <div className="space-y-3 pt-4 border-t border-stone-100 dark:border-zinc-800/80 text-xs">
                        <div className="flex items-center gap-2.5 font-semibold text-stone-900 dark:text-zinc-100">
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                          <span>
                            {tier.isUnlimited
                              ? "Unlimited course access"
                              : tier.initialAllowance
                              ? `${tier.initialAllowance} Initial Course Credit${tier.initialAllowance > 1 ? "s" : ""}${
                                  tier.renewalAllowance ? ` (${tier.renewalAllowance} on renewal)` : ""
                                }`
                              : `${tier.courseAllowance} course selections included`}
                          </span>
                        </div>

                        {tier.benefits && tier.benefits.length > 0
                          ? tier.benefits.map((b, idx) => (
                              <div key={idx} className="flex items-start gap-2.5 text-stone-700 dark:text-zinc-300">
                                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                                <span>{b}</span>
                              </div>
                            ))
                          : (
                            <>
                              <div className="flex items-center gap-2.5 text-stone-700 dark:text-zinc-300">
                                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                                <span>1080p Full HD Bunny Stream CDN video</span>
                              </div>
                              <div className="flex items-center gap-2.5 text-stone-700 dark:text-zinc-300">
                                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                                <span>Private bookmarks &amp; lecture notes</span>
                              </div>
                              <div className="flex items-center gap-2.5 text-stone-700 dark:text-zinc-300">
                                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                                <span>All downloadable code &amp; materials</span>
                              </div>
                            </>
                          )}
                      </div>
                    </div>

                    {/* Action Button */}
                    <div className="pt-6 mt-6 border-t border-stone-100 dark:border-zinc-800">
                      {isCurrentActive ? (
                        <div className="w-full py-3 px-4 rounded-xl text-xs font-bold text-center bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800/40 flex items-center justify-center gap-2 shadow-sm">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          <span>Current Plan</span>
                        </div>
                      ) : hasActiveMembership ? (
                        isLowerTier ? (
                          <div className="space-y-1.5 text-center">
                            <button
                              type="button"
                              disabled
                              className="w-full py-3 px-4 rounded-xl text-xs font-bold text-center bg-stone-100 dark:bg-zinc-800/70 text-stone-400 dark:text-zinc-500 border border-stone-200 dark:border-zinc-700/50 cursor-not-allowed"
                            >
                              Downgrade (Active Plan Running)
                            </button>
                            <p className="text-[10px] text-stone-500 dark:text-zinc-500 leading-tight">
                              Included with your {activeCurrentTier?.name || "current active"} plan.
                            </p>
                          </div>
                        ) : isHigherTier ? (
                          <div className="space-y-1.5 text-center">
                            <button
                              type="button"
                              disabled
                              className="w-full py-3 px-4 rounded-xl text-xs font-bold text-center bg-violet-50 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800/50 cursor-not-allowed"
                            >
                              Upgrade to {tier.name}
                            </button>
                            <p className="text-[10px] text-stone-500 dark:text-zinc-500 leading-tight">
                              Available upon renewal or via Support Desk.
                            </p>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled
                            className="w-full py-3 px-4 rounded-xl text-xs font-bold text-center bg-stone-100 dark:bg-zinc-800 text-stone-400 dark:text-zinc-500 cursor-not-allowed"
                          >
                            Active Plan Running
                          </button>
                        )
                      ) : (
                        <div className="space-y-2">
                          {canAfford ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSubscribeWithWallet(tier)}
                                disabled={isSubmitting}
                                className="btn-specular w-full py-3 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 active:scale-98 cursor-pointer bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-950/20"
                              >
                                {isSubmitting ? (
                                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                ) : (
                                  <>
                                    <Wallet className="w-3.5 h-3.5" />
                                    <span>Quick Purchase with Balance ({tier.formattedPrice || formatMoney({ amountMinor: tier.priceMinor, currency: tier.currency })})</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenCheckout(tier)}
                                className="w-full py-1.5 px-3 text-[11px] text-stone-500 dark:text-zinc-400 hover:text-violet-600 dark:hover:text-purple-300 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <CreditCard className="w-3 h-3" />
                                <span>Or pay with Bank Transfer</span>
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenCheckout(tier)}
                              className="btn-specular w-full py-3 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 active:scale-98 cursor-pointer bg-violet-600 hover:bg-violet-700 text-white shadow-lg shadow-violet-950/20"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>Subscribe ({tier.formattedPrice || formatMoney({ amountMinor: tier.priceMinor, currency: tier.currency })})</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Dynamic Feature Comparison Matrix */}
        <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-xl font-bold text-stone-900 dark:text-white">Compare Membership Plans</h3>
              <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5">
                Side-by-side feature comparison across Free Tier and active paid access options.
              </p>
            </div>
            {user?.membership?.isActive && (
              <span className="self-start sm:self-auto text-xs font-mono px-3 py-1 rounded-full bg-violet-100 dark:bg-violet-950/60 text-violet-800 dark:text-violet-300 border border-violet-200 dark:border-violet-700/40">
                Current: {activeCurrentTier?.name || user.activeSubscription?.tierName || user.activeSubscription?.offerName || user.membership.type}
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-stone-700 dark:text-zinc-300">
              <thead>
                <tr className="border-b border-stone-200 dark:border-zinc-800 text-stone-500 dark:text-zinc-400 uppercase font-mono text-[11px]">
                  <th className="py-3 px-4">Feature</th>
                  {(comparisonMatrix?.columns || [
                    { id: "free", name: "Free Tier", isFreeTier: true, priceFormatted: "Free" },
                    ...tiers.map((t) => ({ id: t.id, name: t.name, isFreeTier: false, priceFormatted: t.formattedPrice }))
                  ]).map((col) => {
                    const isUserCurrent = Boolean(
                      (col.isFreeTier && !user?.membership?.isActive) ||
                      (!col.isFreeTier && isTierCurrentPlan(col.id))
                    );

                    return (
                      <th
                        key={col.id}
                        className={`py-3 px-4 font-bold ${
                          col.isFreeTier
                            ? "text-stone-500 dark:text-zinc-400"
                            : isUserCurrent
                            ? "text-violet-700 dark:text-violet-300 bg-violet-50/50 dark:bg-violet-950/20"
                            : "text-stone-900 dark:text-white"
                        }`}
                      >
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1.5">
                            <span>{col.name}</span>
                            {isUserCurrent && (
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-violet-100 dark:bg-violet-600/30 text-violet-700 dark:text-violet-200 border border-violet-200 dark:border-violet-500/40 uppercase">
                                Current
                              </span>
                            )}
                          </div>
                          {col.priceFormatted && (
                            <span className="text-[10px] font-normal text-stone-500 dark:text-zinc-400 font-mono">
                              {col.priceFormatted}
                            </span>
                          )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-zinc-800/60 font-sans">
                {(comparisonMatrix?.rows || []).map((row) => (
                  <tr key={row.id} className="hover:bg-stone-50 dark:hover:bg-zinc-800/20 transition-colors">
                    <td className="py-3 px-4 font-medium text-stone-900 dark:text-white">
                      {row.featureName}
                    </td>
                    {(comparisonMatrix?.columns || []).map((col) => {
                      const val = col.isFreeTier
                        ? row.freeTierValue
                        : row.tierValues[col.id] || "Included";
                      const isUserCurrent = Boolean(
                        (col.isFreeTier && !user?.membership?.isActive) ||
                        (!col.isFreeTier && isTierCurrentPlan(col.id))
                      );

                      return (
                        <td
                          key={col.id}
                          className={`py-3 px-4 ${
                            isUserCurrent ? "bg-violet-50/40 dark:bg-violet-950/10 font-semibold text-violet-800 dark:text-violet-200" : ""
                          }`}
                        >
                          {val}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* How It Works Walkthrough */}
        <div className="space-y-6">
          <div className="text-center sm:text-left pb-2 border-b border-stone-200 dark:border-zinc-800">
            <h3 className="text-xl font-bold text-stone-900 dark:text-white">How Membership Works</h3>
            <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5">Simple, honest steps from checkout to mastery.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm space-y-3">
              <div className="w-8 h-8 rounded-lg bg-violet-100 dark:bg-violet-600/20 text-violet-700 dark:text-violet-400 font-bold text-sm flex items-center justify-center font-mono">
                1
              </div>
              <h4 className="text-sm font-bold text-stone-900 dark:text-white">Top Up or Select Plan</h4>
              <p className="text-xs text-stone-600 dark:text-zinc-400 leading-relaxed">
                Add funds to your Edclipse Wallet using Card or local bank transfer, or subscribe with 1 click using existing balance.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm space-y-3">
              <div className="w-8 h-8 rounded-lg bg-violet-100 dark:bg-violet-600/20 text-violet-700 dark:text-violet-400 font-bold text-sm flex items-center justify-center font-mono">
                2
              </div>
              <h4 className="text-sm font-bold text-stone-900 dark:text-white">Select Your Courses</h4>
              <p className="text-xs text-stone-600 dark:text-zinc-400 leading-relaxed">
                Browse the curriculum and use your allowance slots to unlock complete courses. Free courses never consume allowance slots!
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm space-y-3">
              <div className="w-8 h-8 rounded-lg bg-violet-100 dark:bg-violet-600/20 text-violet-700 dark:text-violet-400 font-bold text-sm flex items-center justify-center font-mono">
                3
              </div>
              <h4 className="text-sm font-bold text-stone-900 dark:text-white">Stream with Zero Distractions</h4>
              <p className="text-xs text-stone-600 dark:text-zinc-400 leading-relaxed">
                Enjoy high-speed 1080p Bunny Stream video, downloadable project assets, synced notes, and persistent bookmarks.
              </p>
            </div>
          </div>
        </div>

        {/* FAQ Accordion Section */}
        <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-stone-200 dark:border-zinc-800">
            <div>
              <h3 className="text-xl font-bold text-stone-900 dark:text-white">Frequently Asked Questions</h3>
              <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5">Everything you need to know about plans and billing.</p>
            </div>
            <Link href="/faq" className="text-xs text-violet-600 dark:text-violet-400 hover:text-violet-500 flex items-center gap-1 font-medium">
              <span>View All FAQs</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-stone-700 dark:text-zinc-300">
            <div className="p-5 rounded-xl bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-850 space-y-2">
              <h5 className="font-bold text-stone-900 dark:text-white text-sm">Do plans automatically renew?</h5>
              <p className="text-stone-600 dark:text-zinc-400 leading-relaxed">
                No. Edclipse operates on a strict zero-trap policy. When your access duration expires, your account simply transitions to Free Tier. Your progress and notes remain permanently preserved.
              </p>
            </div>

            <div className="p-5 rounded-xl bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-850 space-y-2">
              <h5 className="font-bold text-stone-900 dark:text-white text-sm">Do free courses consume my course allowance?</h5>
              <p className="text-stone-600 dark:text-zinc-400 leading-relaxed">
                Never. Free courses are completely complimentary and can be enrolled into by any active student at any time without using any allowance slots.
              </p>
            </div>

            <div className="p-5 rounded-xl bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-850 space-y-2">
              <h5 className="font-bold text-stone-900 dark:text-white text-sm">How does the 3-day Free Trial work?</h5>
              <p className="text-stone-600 dark:text-zinc-400 leading-relaxed">
                You can activate a 3-day free trial on any eligible premium course directly from its course overview page. The trial starts when you choose the course, not upon account approval.
              </p>
            </div>

            <div className="p-5 rounded-xl bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-850 space-y-2">
              <h5 className="font-bold text-stone-900 dark:text-white text-sm">What payment methods can I use?</h5>
              <p className="text-stone-600 dark:text-zinc-400 leading-relaxed">
                You can fund your Edclipse Wallet using Debit/Credit cards, local bank transfer, or mobile payment services. Wallet top-ups are credited to your balance instantly or upon admin receipt verification.
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Order Confirmation Modal */}
      {orderConfirmation && (
        <Modal
          isOpen={Boolean(orderConfirmation)}
          onClose={() => setOrderConfirmation(null)}
          title="Membership Activated!"
        >
          <div className="space-y-5 text-center p-2">
            <div className="w-14 h-14 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/30">
              <CheckCircle2 className="w-7 h-7" />
            </div>

            <div>
              <h3 className="text-lg font-bold text-stone-900 dark:text-white">Welcome to {orderConfirmation.planName}</h3>
              <p className="text-xs text-stone-600 dark:text-zinc-400 mt-1">
                Your plan is active and ready for immediate course selection.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 text-left space-y-2.5 text-xs font-mono">
              <div className="flex justify-between items-center text-stone-600 dark:text-zinc-400">
                <span>Receipt Number:</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-stone-900 dark:text-white font-bold">{orderConfirmation.orderNumber}</span>
                  <button
                    onClick={() => handleCopyOrderId(orderConfirmation.orderNumber)}
                    className="p-1 hover:text-stone-900 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    {copiedOrderId ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              <div className="flex justify-between text-stone-600 dark:text-zinc-400">
                <span>Duration:</span>
                <span className="text-stone-800 dark:text-zinc-200">{orderConfirmation.durationDays} Days</span>
              </div>
              <div className="flex justify-between text-stone-600 dark:text-zinc-400">
                <span>Allowance:</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">{orderConfirmation.allowance}</span>
              </div>
              <div className="flex justify-between text-stone-600 dark:text-zinc-400">
                <span>Total Paid:</span>
                <span className="text-stone-900 dark:text-white font-bold">{orderConfirmation.amountFormatted}</span>
              </div>
            </div>

            <button
              onClick={() => {
                setOrderConfirmation(null);
                router.push("/");
              }}
              className="btn-specular w-full py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs shadow-md transition-colors cursor-pointer"
            >
              Browse Curriculum &amp; Start Learning
            </button>
          </div>
        </Modal>
      )}

      {/* Subscription Purchase Confirmation Modal */}
      {confirmingTier && (
        <ConfirmModal
          isOpen={!!confirmingTier}
          onClose={() => setConfirmingTier(null)}
          onConfirm={() => executeSubscribeWithWallet(confirmingTier)}
          title={`Activate Plan: ${getTierPresentation({ name: confirmingTier.name, slug: confirmingTier.slug }).cleanName}`}
          badge={{ text: "Membership Subscription", variant: "violet" }}
          description="Confirming will activate your access pass immediately. Edclipse memberships operate on fixed durations and never auto-renew."
          details={[
            {
              label: "Membership Plan",
              value: getTierPresentation({ name: confirmingTier.name, slug: confirmingTier.slug }).cleanName,
            },
            {
              label: "Access Duration",
              value: `${confirmingTier.durationDays} Days Active Access`,
              highlight: true,
            },
            {
              label: "Course Allowance",
              value: confirmingTier.isUnlimited
                ? "Unlimited Course Access"
                : confirmingTier.initialAllowance
                ? `${confirmingTier.initialAllowance} Initial Credits${confirmingTier.renewalAllowance ? ` (${confirmingTier.renewalAllowance} on renewal)` : ""}`
                : `${confirmingTier.courseAllowance} Course Credits Included`,
              highlight: true,
            },
            {
              label: "Plan Price",
              value: confirmingTier.formattedPrice || formatMoney({ amountMinor: confirmingTier.priceMinor, currency: confirmingTier.currency }),
              highlight: true,
            },
            {
              label: "Wallet Balance (Before)",
              value: formatMoney({ amountMinor: walletBalanceMinor, currency: confirmingTier.currency }),
            },
            {
              label: "Wallet Balance (After)",
              value: formatMoney({
                amountMinor: Math.max(0, walletBalanceMinor - confirmingTier.priceMinor),
                currency: confirmingTier.currency,
              }),
              highlight: true,
            },
          ]}
          disclaimer="Your wallet balance will be debited immediately. At the end of the duration, your account transitions gracefully to Free Tier with progress and notes preserved."
          confirmText="Confirm & Activate Plan"
          cancelText="Cancel"
          isLoading={isPurchasingTier === confirmingTier.id}
        />
      )}

      {/* Unified Multi-Rail Checkout Modal (Wallet & Bank Transfer) */}
      <CheckoutModal
        isOpen={Boolean(checkoutTier)}
        onClose={() => setCheckoutTier(null)}
        item={
          checkoutTier
            ? {
                title: checkoutTier.name,
                priceMinor: checkoutTier.priceMinor,
                currency: checkoutTier.currency,
                formattedPrice: checkoutTier.formattedPrice,
                purpose: "SUBSCRIPTION_PURCHASE",
                tierId: checkoutTier.id,
              }
            : null
        }
        selectedCurrency={selectedCurrency}
        userWalletBalanceMinor={walletBalanceMinor}
        onSuccess={() => {
          setCheckoutTier(null);
          loadData();
          emitPlatformStateSync("MEMBERSHIP_MUTATED");
        }}
      />
    </div>
  );
}
