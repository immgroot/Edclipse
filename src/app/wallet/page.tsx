"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Wallet,
  ArrowUpRight,
  Clock,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  X,
  ExternalLink,
  RefreshCw,
  Zap,
  ArrowRight,
  Shield,
  Layers,
  Award,
  DollarSign,
  AlertTriangle,
  Info,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { formatMoney } from "@/lib/payments/regional";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { FeatureUnavailable } from "@/components/ui/FeatureUnavailable";
import { CheckoutModal, CheckoutItem } from "@/components/commerce/CheckoutModal";

interface PendingTopup {
  id: string;
  orderNumber: string;
  amountMinor: number;
  amountFormatted: string;
  currency: string;
  status: string;
  notes?: string;
  createdAt: string;
}

interface TopupHistoryItem {
  id: string;
  orderNumber: string;
  amountMinor: number;
  amountFormatted: string;
  currency: string;
  status: string;
  notes?: string;
  rejectionReason?: string;
  createdAt: string;
  verifiedAt?: string;
}

interface WalletTransactionItem {
  id: string;
  amountMinor: number;
  currency: string;
  type: string;
  status: string;
  source?: string;
  description?: string;
  createdAt: string;
  payment?: {
    orderNumber?: string;
    status: string;
  };
}

export default function WalletPage() {
  const { isFeatureEnabled } = useSiteSettings();
  const [featureBlocked, setFeatureBlocked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<any>(null);
  const [walletBalanceMinor, setWalletBalanceMinor] = useState(0);
  const [walletBalanceFormatted, setWalletBalanceFormatted] = useState("");
  const [hasActiveMembership, setHasActiveMembership] = useState(false);
  const [activePlanName, setActivePlanName] = useState<string | null>(null);
  const [daysRemaining, setDaysRemaining] = useState(0);
  const [transactions, setTransactions] = useState<WalletTransactionItem[]>([]);
  const [pendingTopup, setPendingTopup] = useState<PendingTopup | null>(null);
  const [topupHistory, setTopupHistory] = useState<TopupHistoryItem[]>([]);
  const [discordSupportUrl, setDiscordSupportUrl] = useState("https://discord.gg/edclipse");
  const [paymentInstructions, setPaymentInstructions] = useState("");
  const [paymentTicketInstructions, setPaymentTicketInstructions] = useState("");

  // Top Up Modal State
  const [showTopUpModal, setShowTopUpModal] = useState(false);
  const [topUpPathway, setTopUpPathway] = useState<"AUTOMATED" | "MANUAL_DISCORD">("AUTOMATED");
  const [hasOperationalExternalRails, setHasOperationalExternalRails] = useState(true);
  const [hasOperationalOnlineGateway, setHasOperationalOnlineGateway] = useState(false);
  const [hasOperationalManualTransfer, setHasOperationalManualTransfer] = useState(false);
  const [availableTopUpMethods, setAvailableTopUpMethods] = useState<any[]>([]);
  const [walletCurrency, setWalletCurrency] = useState("USD");
  const [topUpCheckoutCurrency, setTopUpCheckoutCurrency] = useState<"USD" | "PKR" | "INR">("USD");
  const [topUpAmountUnits, setTopUpAmountUnits] = useState<number>(20);
  const [customAmountStr, setCustomAmountStr] = useState<string>("20");
  const [isSubmittingTopUp, setIsSubmittingTopUp] = useState(false);
  const [topUpError, setTopUpError] = useState("");
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

  // Recovery & Context States
  const [savedCheckout, setSavedCheckout] = useState<{
    item: CheckoutItem;
    shortfallMinor?: number;
    returnUrl?: string;
  } | null>(null);
  const [fundingContext, setFundingContext] = useState<{
    neededMinor: number;
    neededFormatted: string;
    planName?: string;
    returnUrl?: string;
  } | null>(null);

  // Cancellation State
  const [isCancelling, setIsCancelling] = useState(false);

  // Unified Checkout Modal State
  const [checkoutItem, setCheckoutItem] = useState<CheckoutItem | null>(null);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);

  // Toast Notification state
  const [actionToast, setActionToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const showToast = (type: "success" | "error", message: string) => {
    setActionToast({ type, message });
    setTimeout(() => setActionToast(null), 5000);
  };

  // Progressive Disclosure & Details Modal State
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [selectedHistoryDetail, setSelectedHistoryDetail] = useState<TopupHistoryItem | null>(null);
  const HISTORY_PER_PAGE = 5;

  const getRegionalConfig = (curr: string) => {
    if (curr === "PKR") {
      return {
        presets: [500, 1000, 2500, 5000],
        symbol: "Rs ",
        min: 500,
        max: 200000,
        minMinor: 50000,
        maxMinor: 20000000,
        minFormatted: "Rs 500",
        maxFormatted: "Rs 200,000",
        step: "50",
        placeholder: "1000",
      };
    }
    if (curr === "INR") {
      return {
        presets: [250, 500, 1000, 2500],
        symbol: "₹",
        min: 200,
        max: 100000,
        minMinor: 20000,
        maxMinor: 10000000,
        minFormatted: "₹200",
        maxFormatted: "₹100,000",
        step: "50",
        placeholder: "500",
      };
    }
    return {
      presets: [10, 20, 50, 100],
      symbol: "$",
      min: 5,
      max: 1000,
      minMinor: 500,
      maxMinor: 100000,
      minFormatted: "$5.00",
      maxFormatted: "$1,000.00",
      step: "1",
      placeholder: "20",
    };
  };

  const currentRegionalConfig = getRegionalConfig(walletCurrency);

  const fetchWalletData = async () => {
    try {
      setLoading(true);
      const [walletRes, meRes] = await Promise.all([
        fetch("/api/wallet", { cache: "no-store" }),
        fetch("/api/auth/me", { cache: "no-store" }),
      ]);

      if (walletRes.status === 403 || walletRes.status === 503) {
        setFeatureBlocked(true);
        return;
      }

      if (meRes.ok) {
        const meData = await meRes.json();
        setUser(meData.user || meData);
      }

      let resolvedWalletCurr = walletCurrency || "USD";
      let resolvedAmountMinor = Math.round(topUpAmountUnits * 100);

      if (walletRes.ok) {
        const wData = await walletRes.json();
        setWalletBalanceMinor(wData.walletBalanceMinor || 0);
        setWalletBalanceFormatted(wData.walletBalanceFormatted || "$0.00");
        if (wData.currency) {
          resolvedWalletCurr = wData.currency;
          setWalletCurrency(wData.currency);
          const regCfg = getRegionalConfig(wData.currency);
          const searchParams =
            typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
          const neededParam = searchParams?.get("needed");
          const neededMinorVal = neededParam ? parseInt(neededParam, 10) : NaN;
          if (!isNaN(neededMinorVal) && neededMinorVal > 0) {
            const neededUnits = Math.max(regCfg.min, Math.ceil(neededMinorVal / 100));
            setTopUpAmountUnits(neededUnits);
            setCustomAmountStr(neededUnits.toString());
            resolvedAmountMinor = neededUnits * 100;
          } else if (wData.currency === "PKR") {
            setTopUpAmountUnits(1000);
            setCustomAmountStr("1000");
            resolvedAmountMinor = 100000;
          } else if (wData.currency === "INR") {
            setTopUpAmountUnits(500);
            setCustomAmountStr("500");
            resolvedAmountMinor = 50000;
          } else {
            setTopUpAmountUnits(20);
            setCustomAmountStr("20");
            resolvedAmountMinor = 2000;
          }
        }
        setHasActiveMembership(Boolean(wData.hasActiveMembership));
        setActivePlanName(wData.planName || null);
        setDaysRemaining(wData.daysRemaining || 0);
        setTransactions(wData.transactions || []);
        setPendingTopup(wData.pendingTopup || null);
        setTopupHistory(wData.topupHistory || []);
        if (wData.discordSupportUrl) setDiscordSupportUrl(wData.discordSupportUrl);
        if (wData.paymentInstructions) setPaymentInstructions(wData.paymentInstructions);
        if (wData.paymentTicketInstructions) setPaymentTicketInstructions(wData.paymentTicketInstructions);
      }

      await loadTopUpCheckoutConfig(undefined, resolvedWalletCurr, resolvedAmountMinor);
    } catch (err) {
      console.error("Failed to load wallet data:", err);
    } finally {
      setLoading(false);
    }
  };

  const loadTopUpCheckoutConfig = async (
    checkoutCurrencyOverride?: "USD" | "PKR" | "INR",
    baseWalletCurrency?: string,
    amountMinorOverride?: number
  ) => {
    const effectiveBaseWalletCurr = baseWalletCurrency || walletCurrency || "USD";
    const effectiveAmountMinor =
      typeof amountMinorOverride === "number"
        ? amountMinorOverride
        : Math.round(topUpAmountUnits * 100);

    const params = new URLSearchParams({
      purpose: "WALLET_TOP_UP",
      walletCurrency: effectiveBaseWalletCurr,
      amountMinor: String(effectiveAmountMinor),
    });
    if (checkoutCurrencyOverride) {
      params.set("currency", checkoutCurrencyOverride);
    }

    const configRes = await fetch(`/api/checkout/config?${params.toString()}`, {
      cache: "no-store",
    }).catch(() => null);

    if (configRes && configRes.ok) {
      const cfgData = await configRes.json();
      const operational = Boolean(cfgData.hasOperationalExternalRails);
      const onlineGatewayOp = Boolean(
        cfgData.methods?.CARD?.available || cfgData.methods?.CRYPTO?.available
      );
      const manualTransferOp = Boolean(cfgData.methods?.BANK_TRANSFER?.available);

      setHasOperationalExternalRails(operational);
      setHasOperationalOnlineGateway(onlineGatewayOp);
      setHasOperationalManualTransfer(manualTransferOp);

      if (
        cfgData.selectedCurrency === "USD" ||
        cfgData.selectedCurrency === "PKR" ||
        cfgData.selectedCurrency === "INR"
      ) {
        setTopUpCheckoutCurrency(cfgData.selectedCurrency);
      }

      if (Array.isArray(cfgData.methodCatalog)) {
        setAvailableTopUpMethods(
          cfgData.methodCatalog.filter(
            (m: any) =>
              m.isSelectable &&
              m.category !== "WALLET" &&
              m.category !== "SUPPORT_TICKET"
          )
        );
      }

      const searchParams =
        typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
      if (operational && searchParams?.get("pathway") !== "MANUAL_DISCORD") {
        setTopUpPathway("AUTOMATED");
      } else if (!operational) {
        setTopUpPathway("MANUAL_DISCORD");
      }
    }
  };

  const handleTopUpCurrencyChange = async (curr: "USD" | "PKR" | "INR") => {
    setTopUpCheckoutCurrency(curr);
    setTopUpError("");
    if (typeof document !== "undefined") {
      document.cookie = `edclipse_currency=${curr}; path=/; max-age=31536000; SameSite=Lax`;
    }
    await loadTopUpCheckoutConfig(curr, walletCurrency, Math.round(topUpAmountUnits * 100));
  };

  useEffect(() => {
    fetchWalletData();

    // Check saved checkout context in sessionStorage
    try {
      if (typeof window !== "undefined") {
        const raw = sessionStorage.getItem("edclipse_pending_checkout");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.item) {
            setSavedCheckout(parsed);
            if (parsed.preferredPathway === "MANUAL_DISCORD") {
              setTopUpPathway("MANUAL_DISCORD");
            }
          }
        }
      }
    } catch {
      // ignore
    }

    // Check URL parameters for direct funding intent
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const neededStr = params.get("needed");
      const plan = params.get("plan");
      const returnUrl = params.get("returnUrl");
      const pathwayParam = params.get("pathway");
      if (pathwayParam === "MANUAL_DISCORD") {
        setTopUpPathway("MANUAL_DISCORD");
      }
      if (neededStr) {
        const neededMinor = parseInt(neededStr, 10);
        if (!isNaN(neededMinor) && neededMinor > 0) {
          const neededUnits = Math.max(currentRegionalConfig.min, Math.ceil(neededMinor / 100));
          setTopUpAmountUnits(neededUnits);
          setCustomAmountStr(neededUnits.toString());
          setFundingContext({
            neededMinor,
            neededFormatted: formatMoney({ amountMinor: neededMinor, currency: walletCurrency }),
            planName: plan || undefined,
            returnUrl: returnUrl || undefined,
          });
          setShowTopUpModal(true);
        }
      }
    }
  }, []);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedOrderId(id);
    setTimeout(() => setCopiedOrderId(null), 2500);
  };

  const handleSelectPreset = (units: number) => {
    setTopUpAmountUnits(units);
    setCustomAmountStr(units.toString());
    setTopUpError("");
  };

  const handleCustomAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setCustomAmountStr(val);
    const parsed = parseFloat(val);
    if (!isNaN(parsed) && parsed > 0) {
      setTopUpAmountUnits(parsed);
      setTopUpError("");
    }
  };

  const handleLaunchCheckoutTopUp = () => {
    if (!hasOperationalExternalRails) {
      setTopUpError("No direct bank or online payment methods are currently active for the selected currency. Please switch currency or use the Discord Ticket method.");
      setTopUpPathway("MANUAL_DISCORD");
      return;
    }
    const amountMinor = Math.round(topUpAmountUnits * 100);
    if (isNaN(amountMinor) || amountMinor < currentRegionalConfig.minMinor) {
      setTopUpError(`Minimum top-up amount is ${currentRegionalConfig.minFormatted}.`);
      return;
    }
    if (amountMinor > currentRegionalConfig.maxMinor) {
      setTopUpError(`Maximum single top-up amount is ${currentRegionalConfig.maxFormatted}.`);
      return;
    }

    setCheckoutItem({
      title: `Wallet Balance Top-Up (${formatMoney({ amountMinor, currency: walletCurrency, showFree: false })})`,
      priceMinor: amountMinor,
      currency: walletCurrency,
      purpose: "WALLET_TOP_UP",
    });
    setShowTopUpModal(false);
    setIsCheckoutOpen(true);
  };

  const handleCreateTopUp = async () => {
    if (isSubmittingTopUp) return;
    const amountMinor = Math.round(topUpAmountUnits * 100);
    if (isNaN(amountMinor) || amountMinor < currentRegionalConfig.minMinor) {
      setTopUpError(`Minimum top-up amount is ${currentRegionalConfig.minFormatted}.`);
      return;
    }
    if (amountMinor > currentRegionalConfig.maxMinor) {
      setTopUpError(`Maximum single top-up amount is ${currentRegionalConfig.maxFormatted}.`);
      return;
    }

    try {
      setIsSubmittingTopUp(true);
      setTopUpError("");

      const res = await fetch("/api/wallet/topup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountMinor }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (res.status === 409 && data.order) {
          setTopUpError(`You already have a pending top-up request (${data.order.orderNumber}).`);
          await fetchWalletData();
        } else {
          setTopUpError(data.error || "Failed to create top-up request.");
        }
        return;
      }

      setShowTopUpModal(false);
      await fetchWalletData();
    } catch (err: any) {
      setTopUpError(err.message || "Network error. Please try again.");
    } finally {
      setIsSubmittingTopUp(false);
    }
  };

  const handleCancelTopup = async (orderNumber: string) => {
    if (!confirm(`Are you sure you want to cancel top-up request ${orderNumber}?`)) {
      return;
    }

    try {
      setIsCancelling(true);
      const res = await fetch("/api/wallet/topup/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: orderNumber }),
      });

      if (res.ok) {
        showToast("success", `Top-up request ${orderNumber} cancelled successfully.`);
        await fetchWalletData();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("edclipse:notification-updated"));
        }
      } else {
        const err = await res.json();
        showToast("error", err.error || "Failed to cancel request.");
      }
    } catch (err: any) {
      showToast("error", "Network error: " + err.message);
    } finally {
      setIsCancelling(false);
    }
  };

  const isEnabled = isFeatureEnabled("feature.wallet", true) && !featureBlocked;
  if (!isEnabled && !loading) {
    return (
      <div className="min-h-screen bg-stone-100 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 flex flex-col font-sans antialiased">
        <Navbar user={user} />
        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <FeatureUnavailable
            title="Edclipse Wallet Unavailable"
            description="The wallet and billing ledger system is currently disabled or temporarily paused by system administrator. Your ledger records remain safely preserved."
          />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-100 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 flex flex-col font-sans antialiased">
      <Navbar user={user} />

      <main className="flex-1 max-w-7xl xl:max-w-[1440px] 2xl:max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8 space-y-8">
        {/* In-app Action Banner / Toast */}
        {actionToast && (
          <div
            className={`p-3.5 rounded-xl border flex items-center justify-between text-xs font-medium animate-in fade-in slide-in-from-top-2 duration-200 ${
              actionToast.type === "success"
                ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-300"
                : "bg-rose-950/40 border-rose-500/40 text-rose-300"
            }`}
          >
            <div className="flex items-center gap-2">
              {actionToast.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{actionToast.message}</span>
            </div>
            <button
              onClick={() => setActionToast(null)}
              className="text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer text-xs"
            >
              ✕
            </button>
          </div>
        )}

        {/* Navigation Breadcrumb / Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 dark:border-[#272732] pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-zinc-400 mb-1">
              <Link href="/account" className="hover:text-zinc-200 transition-colors">
                Account
              </Link>
              <span>/</span>
              <span className="text-emerald-400 font-medium">Wallet</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-zinc-100 flex items-center gap-2.5">
              <Wallet className="w-6 h-6 text-emerald-400" />
              <span>Edclipse Wallet</span>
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
            <span className="px-3 py-1.5 rounded-lg bg-white dark:bg-stone-800 text-emerald-600 dark:text-emerald-400 font-semibold shadow-xs whitespace-nowrap">
              Wallet &amp; Payments
            </span>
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

        {/* Interrupted Checkout Recovery Banner */}
        {savedCheckout && (
          <div className="space-y-2 animate-fade-in">
            {walletBalanceMinor >= savedCheckout.item.priceMinor ? (
              <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-lg shadow-emerald-950/20">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <span>Wallet Funded! Ready to Complete Your Order</span>
                  </div>
                  <p className="text-xs text-zinc-300 max-w-2xl leading-relaxed">
                    Your wallet balance ({walletBalanceFormatted}) is now sufficient to complete your purchase of{" "}
                    <strong className="text-white font-semibold">{savedCheckout.item.title}</strong>.
                    Payment will only occur after your explicit confirmation.
                  </p>
                </div>
                <div className="flex items-center gap-2.5 w-full sm:w-auto shrink-0">
                  <Link
                    href={savedCheckout.returnUrl || "/subscribe"}
                    className="px-4 py-2.5 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 transition-all w-full sm:w-auto"
                  >
                    <span>Return &amp; Complete Order</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof window !== "undefined") {
                        sessionStorage.removeItem("edclipse_pending_checkout");
                      }
                      setSavedCheckout(null);
                    }}
                    className="p-2.5 rounded-xl text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 text-xs transition-colors cursor-pointer"
                    title="Dismiss"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-violet-950/30 border border-violet-500/30 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-violet-300 font-semibold text-xs uppercase tracking-wide">
                    <Zap className="w-4 h-4 text-violet-400 shrink-0" />
                    <span>Funding Wallet for Checkout</span>
                  </div>
                  <p className="text-xs text-zinc-300">
                    Target: <strong className="text-white">{savedCheckout.item.title}</strong> (
                    {formatMoney({ amountMinor: savedCheckout.item.priceMinor, currency: savedCheckout.item.currency })}).
                    Remaining shortfall:{" "}
                    <strong className="text-amber-300 font-mono font-bold">
                      {formatMoney({
                        amountMinor: Math.max(0, savedCheckout.item.priceMinor - walletBalanceMinor),
                        currency: savedCheckout.item.currency,
                      })}
                    </strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const neededUnits = Math.max(
                      currentRegionalConfig.min,
                      Math.ceil(Math.max(0, savedCheckout.item.priceMinor - walletBalanceMinor) / 100)
                    );
                    setTopUpAmountUnits(neededUnits);
                    setCustomAmountStr(neededUnits.toString());
                    if (!hasOperationalExternalRails) {
                      setTopUpPathway("MANUAL_DISCORD");
                    }
                    setShowTopUpModal(true);
                  }}
                  disabled={Boolean(pendingTopup)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-50 transition-all shrink-0 cursor-pointer"
                >
                  Top Up Shortfall
                </button>
              </div>
            )}
          </div>
        )}

        {/* 1. Authoritative Balance & Action Card */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Main Balance Card */}
          <div className="md:col-span-2 bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 sm:p-8 relative overflow-hidden shadow-sm text-stone-900 dark:text-zinc-100">
            <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />

            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400/90 font-mono flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Available Stored Balance
              </span>
              <button
                onClick={fetchWalletData}
                disabled={loading}
                className="p-1.5 text-zinc-400 hover:text-zinc-200 rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
                title="Refresh balance"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-baseline gap-2 sm:gap-4 mb-6">
              {loading ? (
                <div className="h-12 w-48 bg-zinc-800 rounded animate-pulse" />
              ) : (
                <>
                  <span className="text-4xl sm:text-5xl font-black font-mono tracking-tight text-stone-900 dark:text-zinc-100">
                    {walletBalanceFormatted || "—"}
                  </span>
                  <span className="text-xs text-stone-500 dark:text-zinc-400">
                    {walletCurrency} • Server-Authoritative
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                onClick={() => {
                  setTopUpError("");
                  setShowTopUpModal(true);
                }}
                disabled={Boolean(pendingTopup)}
                className={`px-5 py-2.5 rounded-xl font-semibold text-sm flex items-center gap-2 shadow-lg transition-all ${
                  pendingTopup
                    ? "bg-zinc-800 text-zinc-500 cursor-not-allowed border border-zinc-700/50"
                    : "bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/20 active:scale-95 cursor-pointer"
                }`}
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>{pendingTopup ? "Top-Up Pending" : "Top Up Wallet"}</span>
              </button>

              <Link
                href="/subscribe"
                className="px-4 py-2.5 rounded-xl font-medium text-sm text-stone-700 dark:text-zinc-300 hover:text-stone-900 dark:hover:text-white bg-stone-100 dark:bg-zinc-800/80 hover:bg-stone-200 dark:hover:bg-zinc-800 border border-stone-200 dark:border-zinc-700/60 transition-colors flex items-center gap-2 cursor-pointer"
              >
                <Zap className="w-4 h-4 text-violet-400" />
                <span>Spend on Membership</span>
              </Link>
            </div>
          </div>

          {/* Membership / Quick Info Card */}
          <div className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 flex flex-col justify-between shadow-sm text-stone-900 dark:text-zinc-100">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Membership Status
                </span>
                <Zap className="w-4 h-4 text-violet-400" />
              </div>
              <h3 className="text-lg font-bold text-stone-900 dark:text-zinc-100">
                {hasActiveMembership
                  ? activePlanName
                    ? `Active Plan: ${activePlanName}`
                    : "Active Membership"
                  : "No Active Membership"}
              </h3>
              <p className="text-xs text-stone-500 dark:text-zinc-400 mt-1 leading-relaxed">
                {hasActiveMembership
                  ? `${daysRemaining === Infinity ? "Unlimited" : daysRemaining} days remaining on your platform access plan.`
                  : "Use your wallet funds to unlock courses or platform subscriptions."}
              </p>
            </div>

            <div className="pt-4 border-t border-stone-200 dark:border-zinc-800/80 mt-4">
              <Link
                href="/subscribe"
                className="text-xs text-violet-400 hover:text-violet-300 font-semibold flex items-center gap-1.5"
              >
                <span>Browse Membership Plans</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>

        {/* 2. Active Pending Top-Up Banner (Enforced Invariant) */}
        {pendingTopup && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-6 sm:p-7 relative overflow-hidden shadow-sm animate-fade-in text-stone-900 dark:text-zinc-100">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold font-mono uppercase tracking-wide flex items-center gap-1.5 ${
                      pendingTopup.status === "UNDER_REVIEW"
                        ? "bg-purple-500/20 text-purple-300 border border-purple-500/40"
                        : "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                    }`}
                  >
                    <Clock className="w-3 h-3 text-amber-400 animate-spin" />
                    <span>
                      {pendingTopup.status === "UNDER_REVIEW"
                        ? "RECEIPT UNDER REVIEW"
                        : "AWAITING PAYMENT / VERIFICATION"}
                    </span>
                  </span>
                  <span className="text-xs text-stone-500 dark:text-zinc-400">
                    Created {new Date(pendingTopup.createdAt).toLocaleDateString()}
                  </span>
                </div>

                <div>
                  <h3 className="text-xl font-bold text-stone-900 dark:text-zinc-100">
                    Pending Wallet Top-Up Request:{" "}
                    <span className="font-mono text-emerald-400">{pendingTopup.amountFormatted}</span>
                  </h3>
                  <p className="text-xs text-stone-600 dark:text-zinc-300 mt-1 max-w-2xl leading-relaxed">
                    {pendingTopup.status === "UNDER_REVIEW"
                      ? "Your payment proof receipt has been submitted and is currently being verified by platform staff. Your wallet balance will be credited automatically once confirmed."
                      : paymentInstructions ||
                        "Complete your payment transfer and submit your confirmation receipt in an Edclipse Discord payment ticket."}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <div className="flex items-center gap-2 bg-stone-100 dark:bg-zinc-900/90 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700/60 font-mono text-xs text-stone-800 dark:text-zinc-200">
                    <span className="text-zinc-500 select-none">Order ID:</span>
                    <span className="font-bold text-violet-300">{pendingTopup.orderNumber}</span>
                    <button
                      onClick={() => handleCopy(pendingTopup.orderNumber, pendingTopup.orderNumber)}
                      className="ml-1 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                      title="Copy Order ID"
                    >
                      {copiedOrderId === pendingTopup.orderNumber ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  <a
                    href={discordSupportUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white flex items-center gap-1.5 transition-colors shadow-sm"
                  >
                    <span>Open Discord Ticket</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>

                  <button
                    onClick={() => handleCancelTopup(pendingTopup.orderNumber)}
                    disabled={isCancelling}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 border border-rose-500/30 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isCancelling ? "Cancelling..." : "Cancel Request"}
                  </button>
                </div>
              </div>

              {/* Notice note */}
              <div className="bg-stone-50 dark:bg-zinc-900/80 p-4 rounded-xl border border-stone-200 dark:border-zinc-800 text-xs text-stone-600 dark:text-zinc-400 space-y-1.5 md:w-72 shrink-0">
                <div className="font-semibold text-stone-900 dark:text-zinc-200 flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Administrative Security</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  Funds are credited immediately upon administrator payment verification. You may have one active top-up at a time.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* 3. Authoritative Wallet Transaction Ledger */}
        <div className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 space-y-4 shadow-sm text-stone-900 dark:text-zinc-100">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
                <span>Wallet Ledger Transactions</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 border border-stone-200 dark:border-zinc-700 font-mono">
                  {transactions.length}
                </span>
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Every credit and debit applied to your authoritative wallet balance.
              </p>
            </div>
          </div>

          {transactions.length === 0 ? (
            <div className="text-center py-12 border border-dashed border-zinc-800 rounded-xl">
              <Wallet className="w-10 h-10 text-zinc-600 mx-auto mb-2" />
              <p className="text-sm font-medium text-zinc-400">No transactions recorded yet.</p>
              <p className="text-xs text-zinc-500 mt-1">
                Top up your wallet or make a purchase to see your ledger activity.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-zinc-800 text-stone-500 dark:text-zinc-400 font-mono uppercase text-[10px]">
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3">Description</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                    <th className="py-3 px-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-zinc-800/60 font-sans">
                  {transactions.map((tx) => {
                    const isCredit = tx.amountMinor > 0;
                    return (
                      <tr key={tx.id} className="hover:bg-stone-50 dark:hover:bg-zinc-800/30 transition-colors">
                        <td className="py-3 px-3 text-zinc-400 font-mono text-[11px] whitespace-nowrap">
                          {new Date(tx.createdAt).toLocaleDateString()}{" "}
                          <span className="text-zinc-600">
                            {new Date(tx.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold font-mono bg-zinc-800 text-zinc-300 border border-zinc-700">
                            {tx.type}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-stone-700 dark:text-zinc-300 max-w-xs truncate">
                          {tx.description || "Wallet Transaction"}
                          {tx.payment?.orderNumber && (
                            <span className="ml-1.5 font-mono text-[10px] text-zinc-500">
                              ({tx.payment.orderNumber})
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold whitespace-nowrap">
                          <span className={isCredit ? "text-emerald-400" : "text-rose-400"}>
                            {isCredit ? "+" : "-"}{formatMoney({ amountMinor: Math.abs(tx.amountMinor), currency: tx.currency, showFree: false })}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                            {tx.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 4. Top-Up Requests History */}
        <div className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 space-y-4 shadow-sm text-stone-900 dark:text-zinc-100">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
                <span>Top-Up Requests History</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 border border-stone-200 dark:border-zinc-700 font-mono">
                  {topupHistory.length}
                </span>
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Audit trail of all manual wallet top-up payment requests.
              </p>
            </div>
          </div>

          {topupHistory.length === 0 ? (
            <div className="text-center py-8 border border-dashed border-zinc-800 rounded-xl">
              <p className="text-xs text-zinc-500">No top-up requests on record.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-zinc-800 text-stone-500 dark:text-zinc-400 font-mono uppercase text-[10px]">
                      <th className="py-3 px-3">Order Number</th>
                      <th className="py-3 px-3">Date</th>
                      <th className="py-3 px-3">Amount</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-zinc-800/60 font-sans">
                    {(showAllHistory
                      ? topupHistory.slice(
                          (historyPage - 1) * HISTORY_PER_PAGE,
                          historyPage * HISTORY_PER_PAGE
                        )
                      : topupHistory.slice(0, 3)
                    ).map((req) => (
                      <tr key={req.id} className="hover:bg-stone-50 dark:hover:bg-zinc-800/30 transition-colors">
                        <td className="py-3 px-3 font-mono font-bold text-violet-300 whitespace-nowrap">
                          {req.orderNumber}
                        </td>
                        <td className="py-3 px-3 text-zinc-400 font-mono text-[11px] whitespace-nowrap">
                          {new Date(req.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-stone-900 dark:text-zinc-100 whitespace-nowrap">
                          {req.amountFormatted}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {(() => {
                            let label = req.status;
                            let color = "bg-zinc-800 text-zinc-400 border-zinc-700";
                            if (req.status === "VERIFIED" || req.status === "APPROVED") {
                              label = "Verified";
                              color = "bg-emerald-500/10 text-emerald-400 border-emerald-500/30";
                            } else if (req.status === "AWAITING_PAYMENT") {
                              label = "Pending";
                              color = "bg-amber-500/10 text-amber-400 border-amber-500/30";
                            } else if (req.status === "SUBMITTED" || req.status === "UNDER_REVIEW") {
                              label = "Under Review";
                              color = "bg-cyan-500/10 text-cyan-400 border-cyan-500/30";
                            } else if (req.status === "REJECTED") {
                              label = "Rejected";
                              color = "bg-rose-500/10 text-rose-400 border-rose-500/30";
                            } else if (req.status === "CANCELLED") {
                              label = "Cancelled";
                              color = "bg-zinc-800/80 text-zinc-400 border-zinc-700/60";
                            }
                            return (
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold font-mono border ${color}`}>
                                {label}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          {req.rejectionReason || req.notes ? (
                            <button
                              type="button"
                              onClick={() => setSelectedHistoryDetail(req)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-zinc-800/80 hover:bg-zinc-750 text-zinc-300 hover:text-white border border-zinc-700/80 transition-colors cursor-pointer"
                            >
                              <Info className="w-3 h-3 text-violet-400" />
                              <span>View Details</span>
                            </button>
                          ) : (
                            <span className="text-zinc-500 text-xs">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Progressive Disclosure Controls */}
              {topupHistory.length > 3 && !showAllHistory && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setShowAllHistory(true)}
                    className="w-full py-2.5 rounded-xl text-xs font-semibold text-violet-400 hover:text-violet-300 bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 transition-colors cursor-pointer text-center"
                  >
                    View More Requests ({topupHistory.length - 3} more)
                  </button>
                </div>
              )}

              {showAllHistory && Math.ceil(topupHistory.length / HISTORY_PER_PAGE) > 1 && (
                <div className="flex items-center justify-between pt-3 border-t border-zinc-800/80 text-xs text-zinc-400">
                  <span>
                    Page {historyPage} of {Math.ceil(topupHistory.length / HISTORY_PER_PAGE)} ({topupHistory.length} total)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={historyPage <= 1}
                      onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                      className="p-1.5 rounded-lg bg-zinc-800 text-zinc-300 hover:bg-zinc-700 disabled:opacity-40 transition-colors cursor-pointer"
                      aria-label="Previous page"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={historyPage >= Math.ceil(topupHistory.length / HISTORY_PER_PAGE)}
                      onClick={() =>
                        setHistoryPage((p) =>
                          Math.min(Math.ceil(topupHistory.length / HISTORY_PER_PAGE), p + 1)
                        )
                      }
                      className="p-1.5 rounded-lg bg-zinc-800 text-zinc-300 hover:bg-zinc-700 disabled:opacity-40 transition-colors cursor-pointer"
                      aria-label="Next page"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAllHistory(false);
                        setHistoryPage(1);
                      }}
                      className="ml-2 text-xs text-zinc-500 hover:text-zinc-300 cursor-pointer"
                    >
                      Collapse
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 5. Support / Help Info Box */}
        <div className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm text-stone-900 dark:text-zinc-100">
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span>Need help with a payment or top-up?</span>
            </h4>
            <p className="text-xs text-zinc-400 max-w-2xl leading-relaxed">
              Our payment support team is available on Discord to verify transfers, answer billing questions, and assist with custom payment methods.
            </p>
          </div>
          <a
            href={discordSupportUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-800 dark:text-zinc-200 hover:text-stone-900 dark:hover:text-white border border-stone-200 dark:border-zinc-700 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Visit Discord Support</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </main>

      {/* Top Up Modal */}
      {showTopUpModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5 animate-scale-up text-stone-900 dark:text-zinc-100">
            <div className="flex items-center justify-between border-b border-stone-200 dark:border-zinc-800 pb-3">
              <div className="flex items-center gap-2 text-stone-900 dark:text-zinc-100 font-bold">
                <Wallet className="w-5 h-5 text-emerald-400" />
                <span>Top Up Wallet</span>
              </div>
              <button
                onClick={() => setShowTopUpModal(false)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-600 dark:hover:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Select or enter the amount you would like to add. A manual payment order will be created for administrative verification.
            </p>

            {/* Preserved Checkout Context Callout inside Top-Up Modal */}
            {(savedCheckout || fundingContext) && (
              <div className="p-3 rounded-xl bg-violet-950/30 border border-violet-500/30 text-xs space-y-1">
                <div className="flex items-center justify-between font-semibold text-violet-300">
                  <span className="flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                    <span>Funding for: {savedCheckout?.item.title || fundingContext?.planName || "Order"}</span>
                  </span>
                  <span className="font-mono text-amber-300">
                    Shortfall:{" "}
                    {formatMoney({
                      amountMinor: Math.max(
                        0,
                        (savedCheckout?.item.priceMinor ?? fundingContext?.neededMinor ?? 0) - walletBalanceMinor
                      ),
                      currency: savedCheckout?.item.currency || walletCurrency,
                    })}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Your purchase context is saved. Once your top-up is credited, you can return and confirm your order.
                </p>
              </div>
            )}

            {/* Presets */}
            <div className="space-y-2">
              <label className="text-[11px] font-semibold text-zinc-300 uppercase tracking-wider">
                Select Amount ({walletCurrency})
              </label>
              <div className="grid grid-cols-4 gap-2">
                {currentRegionalConfig.presets.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => handleSelectPreset(amt)}
                    className={`py-2 px-3 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer ${
                      topUpAmountUnits === amt && customAmountStr === amt.toString()
                        ? "bg-emerald-600 text-white border border-emerald-500 shadow-md shadow-emerald-600/30"
                        : "bg-zinc-800/80 hover:bg-zinc-800 text-zinc-300 border border-zinc-700/60"
                    }`}
                  >
                    {currentRegionalConfig.symbol}{amt.toLocaleString()}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Amount */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-zinc-300 uppercase tracking-wider">
                Or Custom Amount ({currentRegionalConfig.minFormatted} – {currentRegionalConfig.maxFormatted})
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 font-mono font-bold">
                  {currentRegionalConfig.symbol.trim()}
                </span>
                <input
                  type="number"
                  min={currentRegionalConfig.min}
                  max={currentRegionalConfig.max}
                  step={currentRegionalConfig.step}
                  value={customAmountStr}
                  onChange={handleCustomAmountChange}
                  className={`w-full bg-zinc-950 border border-zinc-700 rounded-xl pr-4 py-2.5 text-sm font-mono text-zinc-100 focus:outline-none focus:border-emerald-500 ${
                    currentRegionalConfig.symbol.trim().length > 1 ? "pl-12" : "pl-8"
                  }`}
                  placeholder={currentRegionalConfig.placeholder}
                />
              </div>
            </div>

            {topUpError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{topUpError}</span>
              </div>
            )}

            {/* Active Pending Request Guard */}
            {pendingTopup && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2 text-xs">
                <div className="flex items-center justify-between font-semibold text-amber-300">
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-400 animate-spin" />
                    <span>Active Pending Top-Up Exists</span>
                  </div>
                  <span className="font-mono text-zinc-400">{pendingTopup.orderNumber}</span>
                </div>
                <p className="text-[11px] text-zinc-300">
                  You already have a pending top-up request for{" "}
                  <strong className="text-white font-mono">{pendingTopup.amountFormatted}</strong>. You cannot create a second request until this is completed or cancelled.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <a
                    href={discordSupportUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#5865F2] hover:bg-[#4752C4] text-white flex items-center gap-1 transition-colors"
                  >
                    <span>Open Discord Ticket</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setShowTopUpModal(false);
                      handleCancelTopup(pendingTopup.orderNumber);
                    }}
                    disabled={isCancelling}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-rose-400 hover:text-rose-300 bg-rose-950/30 hover:bg-rose-950/50 border border-rose-500/30 transition-colors cursor-pointer"
                  >
                    Cancel Existing Request
                  </button>
                </div>
              </div>
            )}

            {/* Top-Up Currency Indicator */}
            <div className="flex items-center justify-between text-xs pt-1">
              <span className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">Top-Up Currency</span>
              <span className="font-semibold text-zinc-200 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 font-mono text-[11px]">
                {walletCurrency} (Credits {walletCurrency} Wallet)
              </span>
            </div>

            {/* Top-Up Pathway Switcher */}
            <div className="space-y-1.5 pt-1">
              <label className="text-[11px] font-semibold text-zinc-300 uppercase tracking-wider">
                Select Top-Up Method
              </label>
              <div className="grid grid-cols-2 gap-2 bg-zinc-950 p-1 rounded-xl border border-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    if (hasOperationalExternalRails) {
                      setTopUpPathway("AUTOMATED");
                      setTopUpError("");
                    } else {
                      setTopUpError(
                        "No direct bank or online payment methods are currently active for this currency. Please switch currency or use Discord Ticket."
                      );
                    }
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    topUpPathway === "AUTOMATED"
                      ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/30"
                      : !hasOperationalExternalRails
                      ? "text-zinc-600 opacity-60 cursor-not-allowed"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>
                    {!hasOperationalOnlineGateway && hasOperationalManualTransfer
                      ? "Bank & Local Transfer"
                      : "Online Checkout"}
                  </span>
                  {!hasOperationalExternalRails && (
                    <span className="text-[9px] px-1 rounded bg-zinc-800 text-zinc-400 ml-1">Offline</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTopUpPathway("MANUAL_DISCORD");
                    setTopUpError("");
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    topUpPathway === "MANUAL_DISCORD"
                      ? "bg-[#5865F2] text-white shadow-md shadow-[#5865F2]/30"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Discord Ticket</span>
                </button>
              </div>
            </div>

            {/* Pathway description */}
            {topUpPathway === "AUTOMATED" ? (
              hasOperationalExternalRails ? (
                <div className="p-3 rounded-xl bg-zinc-950/60 border border-zinc-800 text-[11px] text-zinc-400 space-y-2">
                  <span className="font-semibold text-emerald-400 flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5" />
                    <span>
                      {!hasOperationalOnlineGateway && hasOperationalManualTransfer
                        ? "Available Bank & Local Transfer Methods:"
                        : "Available In-App Top-Up Methods:"}
                    </span>
                  </span>
                  {availableTopUpMethods.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {availableTopUpMethods.map((m: any) => (
                        <span
                          key={m.key}
                          className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-semibold text-[10px]"
                        >
                          {m.shortLabel || m.label} ({m.currencyScope})
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <p>
                    {!hasOperationalOnlineGateway && hasOperationalManualTransfer
                      ? "Complete your top-up via verified Bank / Local Transfer with in-app receipt upload. Balance is credited once our finance team verifies your transfer."
                      : "Complete your top-up via verified Bank / Local Transfer (with in-app receipt upload) or active online gateways. Balance is credited upon payment verification."}
                  </p>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-300 space-y-1">
                  <span className="font-semibold flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                    <span>Direct Payment Rails Unavailable ({topUpCheckoutCurrency || walletCurrency})</span>
                  </span>
                  <p>
                    No direct bank transfer or online gateway is currently active for{" "}
                    <strong>{topUpCheckoutCurrency || walletCurrency}</strong>. Switch your payment currency above or select the Discord Ticket method.
                  </p>
                </div>
              )
            ) : (
              <div className="p-3 rounded-xl bg-[#5865F2]/10 border border-[#5865F2]/30 text-[11px] text-zinc-300 space-y-1">
                <span className="font-semibold text-[#858efa] flex items-center gap-1">
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Manual Staff Ticket Fallback:</span>
                </span>
                <p>
                  Creates a reserved order reference and opens an Edclipse Discord payment ticket.
                  Our team will verify your transfer and credit your wallet.
                </p>
              </div>
            )}

            <div className="flex flex-col gap-2 pt-2">
              {topUpPathway === "AUTOMATED" ? (
                <button
                  type="button"
                  onClick={handleLaunchCheckoutTopUp}
                  disabled={!hasOperationalExternalRails || Boolean(pendingTopup)}
                  className="w-full py-2.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-600/30 cursor-pointer"
                >
                  <span>
                    {!hasOperationalExternalRails
                      ? "Direct Transfer Inactive"
                      : !hasOperationalOnlineGateway && hasOperationalManualTransfer
                      ? `Continue with Bank / Local Transfer (${formatMoney({
                          amountMinor: Math.round(topUpAmountUnits * 100),
                          currency: walletCurrency,
                          showFree: false,
                        })})`
                      : `Proceed to Online Checkout (${formatMoney({
                          amountMinor: Math.round(topUpAmountUnits * 100),
                          currency: walletCurrency,
                          showFree: false,
                        })})`}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCreateTopUp}
                  disabled={isSubmittingTopUp || Boolean(pendingTopup)}
                  className="w-full py-2.5 rounded-xl text-xs font-bold text-white bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-[#5865F2]/30 cursor-pointer"
                >
                  {isSubmittingTopUp ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Creating Order &amp; Opening Discord...</span>
                    </>
                  ) : (
                    <>
                      <span>
                        Create Order &amp; Open Discord (
                        {formatMoney({
                          amountMinor: Math.round(topUpAmountUnits * 100),
                          currency: walletCurrency,
                          showFree: false,
                        })}
                        )
                      </span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowTopUpModal(false)}
                className="w-full py-2 rounded-xl text-xs font-medium text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top-Up Request Details Modal */}
      {selectedHistoryDetail && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-scale-up">
            <div className="flex items-center justify-between border-b border-stone-200 dark:border-zinc-800 pb-3">
              <div className="flex items-center gap-2">
                <Info className="w-5 h-5 text-violet-400" />
                <h3 className="font-bold text-sm text-zinc-100">Top-Up Request Details</h3>
              </div>
              <button
                onClick={() => setSelectedHistoryDetail(null)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-600 dark:hover:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex justify-between items-center py-1 border-b border-zinc-800/60">
                <span className="text-zinc-400">Order Number</span>
                <span className="font-mono font-bold text-violet-300">
                  {selectedHistoryDetail.orderNumber}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-zinc-800/60">
                <span className="text-zinc-400">Date Created</span>
                <span className="text-zinc-200 font-mono">
                  {new Date(selectedHistoryDetail.createdAt).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-zinc-800/60">
                <span className="text-zinc-400">Amount</span>
                <span className="font-mono font-bold text-zinc-100">
                  {selectedHistoryDetail.amountFormatted}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-zinc-800/60">
                <span className="text-zinc-400">Status</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-zinc-800 text-zinc-200 border border-zinc-700">
                  {selectedHistoryDetail.status}
                </span>
              </div>

              {selectedHistoryDetail.rejectionReason && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 space-y-1">
                  <span className="font-semibold block text-[11px] uppercase tracking-wider text-rose-400">
                    Rejection Reason
                  </span>
                  <p className="leading-relaxed">{selectedHistoryDetail.rejectionReason}</p>
                </div>
              )}

              {selectedHistoryDetail.notes && (
                <div className="p-3 rounded-xl bg-zinc-950/60 border border-zinc-800 text-zinc-300 space-y-1">
                  <span className="font-semibold block text-[11px] uppercase tracking-wider text-zinc-400">
                    Notes & Audit Trail
                  </span>
                  <p className="leading-relaxed">{selectedHistoryDetail.notes}</p>
                </div>
              )}
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setSelectedHistoryDetail(null)}
                className="w-full py-2.5 rounded-xl text-xs font-semibold text-zinc-300 bg-zinc-800 hover:bg-zinc-700 transition-colors cursor-pointer text-center"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Multi-Rail Checkout Modal */}
      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        item={checkoutItem}
        userWalletBalanceMinor={walletBalanceMinor}
        selectedCurrency={(walletCurrency as "USD" | "PKR" | "INR") || "USD"}
        onSuccess={() => {
          fetchWalletData();
          showToast("success", "Wallet funding payment completed! Your balance has been updated.");
        }}
      />
    </div>
  );
}
