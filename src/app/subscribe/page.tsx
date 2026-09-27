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
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";

interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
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

interface SiteSettingsData {
  discordSupportUrl: string;
  paymentInstructions: string;
  paymentTicketInstructions: string;
}

export default function SubscribePage() {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [offers, setOffers] = useState<OfferOption[]>([]);
  const [walletBalanceMinor, setWalletBalanceMinor] = useState<number>(0);
  const [siteSettings, setSiteSettings] = useState<SiteSettingsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Purchasing states
  const [isPurchasingWithWallet, setIsPurchasingWithWallet] = useState<string | null>(null);
  const [isQuickPurchasing, setIsQuickPurchasing] = useState<string | null>(null);
  const [orderConfirmation, setOrderConfirmation] = useState<any | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState(false);
  const [actionNotice, setActionNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadData = async () => {
    try {
      const [meRes, offersRes, walletRes, settingsRes] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }),
        fetch("/api/offers", { cache: "no-store" }),
        fetch("/api/wallet", { cache: "no-store" }),
        fetch("/api/settings/public", { cache: "no-store" }),
      ]);

      if (meRes.ok) {
        const meJson = await meRes.json();
        setUser(meJson.user || null);
      }

      if (offersRes.ok) {
        const offersJson = await offersRes.json();
        setOffers(offersJson.offers || []);
      }

      if (walletRes.ok) {
        const walletJson = await walletRes.json();
        if (typeof walletJson.walletBalanceMinor === "number") {
          setWalletBalanceMinor(walletJson.walletBalanceMinor);
        }
      }

      if (settingsRes.ok) {
        const settingsJson = await settingsRes.json();
        setSiteSettings(settingsJson);
      }
    } catch (err) {
      console.error("Failed to load subscription store data:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handlePayWithWallet = async (offer: OfferOption) => {
    if (isPurchasingWithWallet) return;
    try {
      setIsPurchasingWithWallet(offer.id);
      setActionNotice(null);
      const res = await fetch(`/api/offers/${offer.id}/purchase-with-wallet`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({
          type: "success",
          text: `Successfully unlocked ${offer.name}! Your membership and course allowances are now active.`,
        });
        await loadData();
      } else {
        setActionNotice({
          type: "error",
          text: data.error || "Failed to complete purchase with wallet.",
        });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error processing wallet purchase." });
    } finally {
      setIsPurchasingWithWallet(null);
    }
  };

  const handleQuickPurchase = async (offer: OfferOption) => {
    if (isQuickPurchasing) return;
    try {
      setIsQuickPurchasing(offer.id);
      setActionNotice(null);
      const res = await fetch(`/api/offers/${offer.id}/quick-purchase`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setActionNotice({
          type: "error",
          text: data.error || "Failed to create quick purchase request.",
        });
        return;
      }
      setOrderConfirmation(data);
      if (data.duplicateBlocked) {
        setActionNotice({
          type: "success",
          text: data.message || `You already have an active pending order (${data.order?.orderNumber}).`,
        });
      }
      await loadData();
    } catch {
      setActionNotice({ type: "error", text: "Network error creating quick purchase request." });
    } finally {
      setIsQuickPurchasing(null);
    }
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

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col">
      <Navbar user={user as any} />

      <main className="flex-1 max-w-7xl xl:max-w-[1440px] 2xl:max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8 sm:py-12 space-y-10">
        {/* Breadcrumb & Title */}
        <div className="space-y-3 text-center sm:text-left">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-950/60 border border-violet-700/50 text-xs font-medium text-violet-300">
            <Sparkles className="w-3.5 h-3.5 text-violet-400" />
            <span>Edclipse Membership Plans</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
            Unlock Full Course Access
          </h1>
          <p className="text-sm sm:text-base text-zinc-400 max-w-2xl">
            Choose a plan to activate course selection allowances, stream high-definition lectures, and earn loyalty reward points.
          </p>
        </div>

        {/* Action Notice */}
        {actionNotice && (
          <div
            className={`p-4 rounded-xl border flex items-center justify-between gap-3 text-sm animate-fade-in ${
              actionNotice.type === "success"
                ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-300"
                : "bg-rose-950/40 border-rose-500/40 text-rose-300"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {actionNotice.type === "success" ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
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

        {/* Current Access Tier & Student Wallet Card */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Access Status Card */}
          <div className="lg:col-span-2 p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 backdrop-blur-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <span className="text-xs uppercase font-mono tracking-wider text-zinc-400 font-semibold">
                Your Current Access Tier
              </span>
              {hasActiveMembership ? (
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-violet-500/20 text-violet-300 border border-violet-500/40 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-violet-400" />
                  <span>MEMBERSHIP ACTIVE • {user?.membership?.daysRemaining}d</span>
                </span>
              ) : isTrialActive ? (
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  <span>24-HOUR TRIAL ACTIVE</span>
                </span>
              ) : (
                <span className="px-3 py-1 rounded-full text-xs font-medium bg-zinc-800 text-zinc-400 border border-zinc-700">
                  FREE TIER (Introductory Lessons)
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <p className="text-xs text-zinc-500 font-medium">Status & Plan</p>
                <h3 className="text-lg font-bold text-zinc-100 mt-0.5">
                  {hasActiveMembership
                    ? user?.activeSubscription?.offerName || "Standard Membership"
                    : isTrialActive
                    ? "24-Hour Free Trial"
                    : "Free Tier"}
                </h3>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  {hasActiveMembership
                    ? `Expires on ${new Date(user!.membership!.expiresAt!).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`
                    : isTrialActive
                    ? "Full trial access to one selected course during the 24-hour evaluation window."
                    : "Access to introductory lectures. Select a membership below to unlock full course catalogs."}
                </p>
              </div>

              <div>
                <p className="text-xs text-zinc-500 font-medium">Course Selection Allowance</p>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span className="text-2xl font-black font-mono text-emerald-400">
                    {user?.freeCourseAllowance?.isUnlimited ? "Unlimited" : remainingAllowance}
                  </span>
                  {!user?.freeCourseAllowance?.isUnlimited && (
                    <span className="text-xs text-zinc-400">
                      of {totalAllowance} slots remaining
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400 mt-1">
                  Enrolling in a course unlocks all its video lectures, resources, and bookmarks permanently for your period.
                </p>
              </div>
            </div>
          </div>

          {/* Student Wallet Card */}
          <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 backdrop-blur-sm flex flex-col justify-between space-y-4">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
                <span className="text-xs uppercase font-mono tracking-wider text-zinc-400 font-semibold">
                  Student Wallet
                </span>
                <Wallet className="w-4 h-4 text-emerald-400" />
              </div>

              <div className="mt-4">
                <span className="text-xs text-zinc-500 font-medium">Available Balance</span>
                <div className="text-3xl font-black font-mono text-emerald-400 mt-1">
                  ${(walletBalanceMinor / 100).toFixed(2)}
                </div>
                <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                  Wallet funds can be used for instant 1-click plan activations without awaiting manual verification.
                </p>
              </div>
            </div>

            <Link
              href="/wallet"
              className="w-full py-2 px-3 text-center rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-xs font-medium transition-colors"
            >
              Manage / Top-Up Wallet
            </Link>
          </div>
        </div>

        {/* Offers Grid */}
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-zinc-800">
            <div>
              <h2 className="text-xl font-bold text-zinc-100">Available Membership Offers</h2>
              <p className="text-xs text-zinc-400">
                Transparent pricing with no auto-renewing hidden charges.
              </p>
            </div>
            <Link
              href="/faq"
              className="text-xs text-violet-400 hover:text-violet-300 flex items-center gap-1.5 self-start sm:self-auto"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Membership FAQ</span>
            </Link>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-80 rounded-2xl bg-zinc-900/40 border border-zinc-800 animate-pulse" />
              ))}
            </div>
          ) : offers.length === 0 ? (
            <div className="p-8 rounded-2xl bg-zinc-900/40 border border-zinc-800 text-center space-y-3">
              <Layers className="w-10 h-10 text-zinc-600 mx-auto" />
              <h3 className="text-base font-semibold text-zinc-300">No active offers available right now</h3>
              <p className="text-xs text-zinc-500 max-w-md mx-auto">
                Check back soon or contact support in our Discord community to request custom enrollment packages.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {offers.map((offer) => {
                const totalSlots = offer.baseAllowance + offer.bonusAllowance;
                const priceFormatted = `$${(offer.priceMinor / 100).toFixed(2)}`;
                const canAffordWithWallet = walletBalanceMinor >= offer.priceMinor;
                const isPurchasingWallet = isPurchasingWithWallet === offer.id;
                const isPurchasingQuick = isQuickPurchasing === offer.id;

                return (
                  <div
                    key={offer.id}
                    className="relative flex flex-col justify-between p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 hover:border-zinc-700 transition-all shadow-xl group hover:shadow-violet-950/20"
                  >
                    {/* Badge */}
                    {offer.badge && (
                      <div className="absolute -top-3 right-6">
                        <span className="px-3 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-violet-600 text-white shadow-md shadow-violet-600/30 border border-violet-400/40">
                          {offer.badge}
                        </span>
                      </div>
                    )}

                    <div className="space-y-4">
                      {/* Title & Price */}
                      <div>
                        <h3 className="text-xl font-bold text-zinc-100 group-hover:text-violet-300 transition-colors">
                          {offer.name}
                        </h3>
                        <div className="flex items-baseline gap-2 mt-2">
                          <span className="text-3xl font-extrabold font-mono text-white">
                            {priceFormatted}
                          </span>
                          <span className="text-xs text-zinc-400 font-medium">
                            / {offer.durationDays} Days
                          </span>
                        </div>
                      </div>

                      {offer.studentDescription && (
                        <p className="text-xs text-zinc-400 leading-relaxed min-h-[36px]">
                          {offer.studentDescription}
                        </p>
                      )}

                      {/* Benefits List */}
                      <div className="space-y-2.5 pt-3 border-t border-zinc-800/80 text-xs">
                        <div className="flex items-center gap-2 text-zinc-200">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span>
                            <strong>{totalSlots} Full Courses</strong> included
                            {offer.bonusAllowance > 0 && (
                              <span className="text-emerald-400 font-mono text-[11px] ml-1">
                                (+{offer.bonusAllowance} bonus)
                              </span>
                            )}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 text-zinc-200">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span>Full HD Streaming & WebVTT Captions</span>
                        </div>

                        <div className="flex items-center gap-2 text-zinc-200">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span>Private Notes & Bookmarking sync</span>
                        </div>

                        {offer.bonusLoyaltyPoints > 0 && (
                          <div className="flex items-center gap-2 text-amber-300 font-medium">
                            <Gift className="w-4 h-4 text-amber-400 shrink-0" />
                            <span>+{offer.bonusLoyaltyPoints} Bonus Loyalty Points</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Dual Action Buttons */}
                    <div className="space-y-2.5 pt-6 mt-6 border-t border-zinc-800">
                      {/* Option 1: Pay with Wallet */}
                      <button
                        type="button"
                        onClick={() => handlePayWithWallet(offer)}
                        disabled={!canAffordWithWallet || isPurchasingWallet || Boolean(isQuickPurchasing)}
                        className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                          canAffordWithWallet
                            ? "bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-950/40 active:scale-98 cursor-pointer"
                            : "bg-zinc-800/60 text-zinc-500 border border-zinc-800 cursor-not-allowed"
                        }`}
                        title={
                          canAffordWithWallet
                            ? "Activate instantly using your wallet funds"
                            : `Insufficient balance ($${((offer.priceMinor - walletBalanceMinor) / 100).toFixed(2)} needed)`
                        }
                      >
                        {isPurchasingWallet ? (
                          <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                          <>
                            <Wallet className="w-3.5 h-3.5" />
                            <span>
                              {canAffordWithWallet ? "Pay with Wallet (Instant)" : "Insufficient Wallet Balance"}
                            </span>
                          </>
                        )}
                      </button>

                      {/* Option 2: Quick Purchase Order */}
                      <button
                        type="button"
                        onClick={() => handleQuickPurchase(offer)}
                        disabled={Boolean(isPurchasingWithWallet) || Boolean(isQuickPurchasing)}
                        className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white shadow-md shadow-violet-900/30 transition-all flex items-center justify-center gap-2 active:scale-98 cursor-pointer"
                        title="Create order code and pay via Discord support"
                      >
                        {isPurchasingQuick ? (
                          <>
                            <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            <span>Creating request...</span>
                          </>
                        ) : (
                          <>
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>Quick Purchase (Order ID)</span>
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

        {/* Quick Purchase Order Confirmation Modal */}
        {orderConfirmation && (
          <Modal
            isOpen={Boolean(orderConfirmation)}
            onClose={() => setOrderConfirmation(null)}
            title="Order Created • Awaiting Payment"
            maxWidth="max-w-lg"
          >
            <div className="p-6 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30">
                  <Clock className="w-3.5 h-3.5" />
                  <span>AWAITING PAYMENT</span>
                </span>
                <span className="text-lg font-mono font-extrabold text-emerald-400">
                  {orderConfirmation.order?.amountFormatted || "$5.99"}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 text-center space-y-2">
                <span className="text-[10px] uppercase font-mono tracking-wider text-zinc-500 block">
                  Your Unique Order ID
                </span>
                <div className="flex items-center justify-center gap-2">
                  <span className="text-xl sm:text-2xl font-mono font-black text-amber-400 tracking-wider">
                    {orderConfirmation.order?.orderNumber}
                  </span>
                  <button
                    onClick={() => handleCopyOrderId(orderConfirmation.order?.orderNumber)}
                    className="p-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg transition-colors cursor-pointer"
                    title="Copy Order ID"
                  >
                    {copiedOrderId ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Plan: <strong>{orderConfirmation.order?.offerName}</strong> • {orderConfirmation.order?.durationDays} Days • {orderConfirmation.order?.allowance} Course Slots
                </p>
              </div>

              <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800/80 space-y-2.5 text-xs">
                <h4 className="font-semibold text-zinc-200 flex items-center gap-1.5">
                  <MessageSquare className="w-4 h-4 text-indigo-400" />
                  <span>Payment Instructions:</span>
                </h4>
                <ol className="list-decimal list-inside space-y-1.5 text-zinc-400 text-[11px] leading-relaxed">
                  <li>Copy your Order ID: <strong className="font-mono text-amber-300">{orderConfirmation.order?.orderNumber}</strong></li>
                  <li>Join the Edclipse Discord server via the button below.</li>
                  <li>Open a payment support ticket and send your Order ID.</li>
                  <li>Complete payment using PayPal, Crypto, Card, or Bank Transfer.</li>
                  <li>An Administrator will verify your payment and activate your membership immediately.</li>
                </ol>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
                <a
                  href={orderConfirmation.discordSupportUrl || siteSettings?.discordSupportUrl || "https://discord.gg/edclipse"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:flex-1 py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-600/30 transition-all flex items-center justify-center gap-2"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Open Discord Support</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                <button
                  onClick={() => setOrderConfirmation(null)}
                  className="w-full sm:w-auto py-2.5 px-4 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </Modal>
        )}
      </main>
    </div>
  );
}
