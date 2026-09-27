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
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { formatTime } from "@/lib/utils";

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
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<any>(null);
  const [walletBalanceMinor, setWalletBalanceMinor] = useState(0);
  const [walletBalanceFormatted, setWalletBalanceFormatted] = useState("$0.00");
  const [hasActiveMembership, setHasActiveMembership] = useState(false);
  const [daysRemaining, setDaysRemaining] = useState(0);
  const [transactions, setTransactions] = useState<WalletTransactionItem[]>([]);
  const [pendingTopup, setPendingTopup] = useState<PendingTopup | null>(null);
  const [topupHistory, setTopupHistory] = useState<TopupHistoryItem[]>([]);
  const [discordSupportUrl, setDiscordSupportUrl] = useState("https://discord.gg/edclipse");
  const [paymentInstructions, setPaymentInstructions] = useState("");
  const [paymentTicketInstructions, setPaymentTicketInstructions] = useState("");

  // Top Up Modal State
  const [showTopUpModal, setShowTopUpModal] = useState(false);
  const [topUpAmountDollars, setTopUpAmountDollars] = useState<number>(20);
  const [customAmountStr, setCustomAmountStr] = useState<string>("20");
  const [isSubmittingTopUp, setIsSubmittingTopUp] = useState(false);
  const [topUpError, setTopUpError] = useState("");
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

  // Cancellation State
  const [isCancelling, setIsCancelling] = useState(false);

  const fetchWalletData = async () => {
    try {
      setLoading(true);
      const [walletRes, meRes] = await Promise.all([
        fetch("/api/wallet", { cache: "no-store" }),
        fetch("/api/auth/me", { cache: "no-store" }),
      ]);

      if (meRes.ok) {
        const meData = await meRes.json();
        setUser(meData.user || meData);
      }

      if (walletRes.ok) {
        const wData = await walletRes.json();
        setWalletBalanceMinor(wData.walletBalanceMinor || 0);
        setWalletBalanceFormatted(wData.walletBalanceFormatted || "$0.00");
        setHasActiveMembership(Boolean(wData.hasActiveMembership));
        setDaysRemaining(wData.daysRemaining || 0);
        setTransactions(wData.transactions || []);
        setPendingTopup(wData.pendingTopup || null);
        setTopupHistory(wData.topupHistory || []);
        if (wData.discordSupportUrl) setDiscordSupportUrl(wData.discordSupportUrl);
        if (wData.paymentInstructions) setPaymentInstructions(wData.paymentInstructions);
        if (wData.paymentTicketInstructions) setPaymentTicketInstructions(wData.paymentTicketInstructions);
      }
    } catch (err) {
      console.error("Failed to load wallet data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWalletData();
  }, []);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedOrderId(id);
    setTimeout(() => setCopiedOrderId(null), 2500);
  };

  const handleSelectPreset = (dollars: number) => {
    setTopUpAmountDollars(dollars);
    setCustomAmountStr(dollars.toString());
    setTopUpError("");
  };

  const handleCustomAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setCustomAmountStr(val);
    const parsed = parseFloat(val);
    if (!isNaN(parsed) && parsed > 0) {
      setTopUpAmountDollars(parsed);
      setTopUpError("");
    }
  };

  const handleCreateTopUp = async () => {
    const amountMinor = Math.round(topUpAmountDollars * 100);
    if (isNaN(amountMinor) || amountMinor < 500) {
      setTopUpError("Minimum top-up amount is $5.00.");
      return;
    }
    if (amountMinor > 100000) {
      setTopUpError("Maximum single top-up amount is $1,000.00.");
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
        await fetchWalletData();
      } else {
        const err = await res.json();
        alert(err.error || "Failed to cancel request.");
      }
    } catch (err: any) {
      alert("Network error: " + err.message);
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <Navbar user={user} />

      <main className="flex-1 max-w-7xl xl:max-w-[1440px] 2xl:max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8 space-y-8">
        {/* Navigation Breadcrumb / Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-zinc-400 mb-1">
              <Link href="/account" className="hover:text-zinc-200 transition-colors">
                Account
              </Link>
              <span>/</span>
              <span className="text-emerald-400 font-medium">Wallet</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-2.5">
              <Wallet className="w-6 h-6 text-emerald-400" />
              <span>Edclipse Wallet</span>
            </h1>
          </div>

          {/* Quick Subpage Navigation */}
          <div className="flex items-center gap-1.5 bg-zinc-900/80 p-1 rounded-xl border border-zinc-800 text-xs font-medium">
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
            <span className="px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 whitespace-nowrap">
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

        {/* 1. Authoritative Balance & Action Card */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Main Balance Card */}
          <div className="md:col-span-2 bg-gradient-to-br from-zinc-900 to-zinc-900/60 border border-emerald-500/30 rounded-2xl p-6 sm:p-8 relative overflow-hidden shadow-xl">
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
              <span className="text-4xl sm:text-5xl font-black font-mono tracking-tight text-white">
                {walletBalanceFormatted}
              </span>
              <span className="text-xs text-zinc-400">USD • Server-Authoritative</span>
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
                className="px-4 py-2.5 rounded-xl font-medium text-sm text-zinc-300 hover:text-white bg-zinc-800/80 hover:bg-zinc-800 border border-zinc-700/60 transition-colors flex items-center gap-2"
              >
                <Zap className="w-4 h-4 text-violet-400" />
                <span>Spend on Membership</span>
              </Link>
            </div>
          </div>

          {/* Membership / Quick Info Card */}
          <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Membership Status
                </span>
                <Zap className="w-4 h-4 text-violet-400" />
              </div>
              <h3 className="text-lg font-bold text-zinc-100">
                {hasActiveMembership ? "Active Membership" : "No Active Membership"}
              </h3>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                {hasActiveMembership
                  ? `${daysRemaining} days remaining on your platform access plan.`
                  : "Use your wallet funds to unlock courses or platform subscriptions."}
              </p>
            </div>

            <div className="pt-4 border-t border-zinc-800/80 mt-4">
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
          <div className="bg-amber-950/30 border border-amber-500/40 rounded-2xl p-6 sm:p-7 relative overflow-hidden shadow-lg animate-fade-in">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 font-mono uppercase tracking-wide flex items-center gap-1.5">
                    <Clock className="w-3 h-3 text-amber-400 animate-spin" />
                    <span>AWAITING VERIFICATION</span>
                  </span>
                  <span className="text-xs text-zinc-400">
                    Created {new Date(pendingTopup.createdAt).toLocaleDateString()}
                  </span>
                </div>

                <div>
                  <h3 className="text-xl font-bold text-zinc-100">
                    Pending Wallet Top-Up Request:{" "}
                    <span className="font-mono text-emerald-400">{pendingTopup.amountFormatted}</span>
                  </h3>
                  <p className="text-xs text-zinc-300 mt-1 max-w-2xl leading-relaxed">
                    {paymentInstructions ||
                      "Complete your payment transfer and submit your confirmation receipt in an Edclipse Discord payment ticket."}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <div className="flex items-center gap-2 bg-zinc-900/90 px-3 py-1.5 rounded-lg border border-zinc-700/60 font-mono text-xs text-zinc-200">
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
              <div className="bg-zinc-900/80 p-4 rounded-xl border border-zinc-800 text-xs text-zinc-400 space-y-1.5 md:w-72 shrink-0">
                <div className="font-semibold text-zinc-200 flex items-center gap-1.5">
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
        <div className="bg-zinc-900/50 border border-zinc-800 rounded-2xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-zinc-100 flex items-center gap-2">
                <span>Wallet Ledger Transactions</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-800 text-zinc-300 border border-zinc-700 font-mono">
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
                  <tr className="border-b border-zinc-800 text-zinc-400 font-mono uppercase text-[10px]">
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3">Description</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                    <th className="py-3 px-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 font-sans">
                  {transactions.map((tx) => {
                    const isCredit = tx.amountMinor > 0;
                    return (
                      <tr key={tx.id} className="hover:bg-zinc-800/30 transition-colors">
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
                        <td className="py-3 px-3 text-zinc-300 max-w-xs truncate">
                          {tx.description || "Wallet Transaction"}
                          {tx.payment?.orderNumber && (
                            <span className="ml-1.5 font-mono text-[10px] text-zinc-500">
                              ({tx.payment.orderNumber})
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold whitespace-nowrap">
                          <span className={isCredit ? "text-emerald-400" : "text-rose-400"}>
                            {isCredit ? "+" : "-"}${Math.abs(tx.amountMinor / 100).toFixed(2)}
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
        <div className="bg-zinc-900/50 border border-zinc-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-zinc-100 flex items-center gap-2">
                <span>Top-Up Requests History</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-800 text-zinc-300 border border-zinc-700 font-mono">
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
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400 font-mono uppercase text-[10px]">
                    <th className="py-3 px-3">Order Number</th>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Amount</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 font-sans">
                  {topupHistory.map((req) => (
                    <tr key={req.id} className="hover:bg-zinc-800/30 transition-colors">
                      <td className="py-3 px-3 font-mono font-bold text-violet-300 whitespace-nowrap">
                        {req.orderNumber}
                      </td>
                      <td className="py-3 px-3 text-zinc-400 font-mono text-[11px] whitespace-nowrap">
                        {new Date(req.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-zinc-100 whitespace-nowrap">
                        {req.amountFormatted}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold font-mono ${
                            req.status === "VERIFIED"
                              ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                              : req.status === "AWAITING_PAYMENT" || req.status === "UNDER_REVIEW"
                              ? "bg-amber-500/10 text-amber-400 border border-amber-500/30"
                              : req.status === "REJECTED"
                              ? "bg-rose-500/10 text-rose-400 border border-rose-500/30"
                              : "bg-zinc-800 text-zinc-400 border border-zinc-700"
                          }`}
                        >
                          {req.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right text-zinc-400 max-w-xs truncate">
                        {req.rejectionReason ? (
                          <span className="text-rose-400 font-medium">
                            Reason: {req.rejectionReason}
                          </span>
                        ) : req.notes || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 5. Support / Help Info Box */}
        <div className="bg-zinc-900/30 border border-zinc-800 rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-zinc-200 flex items-center gap-2">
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
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white border border-zinc-700 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>Visit Discord Support</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </main>

      {/* Top Up Modal */}
      {showTopUpModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5 animate-scale-up">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2 text-zinc-100 font-bold">
                <Wallet className="w-5 h-5 text-emerald-400" />
                <span>Top Up Wallet</span>
              </div>
              <button
                onClick={() => setShowTopUpModal(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Select or enter the amount you would like to add. A manual payment order will be created for administrative verification.
            </p>

            {/* Presets */}
            <div className="space-y-2">
              <label className="text-[11px] font-semibold text-zinc-300 uppercase tracking-wider">
                Select Amount (USD)
              </label>
              <div className="grid grid-cols-4 gap-2">
                {[10, 20, 50, 100].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => handleSelectPreset(amt)}
                    className={`py-2 px-3 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer ${
                      topUpAmountDollars === amt && customAmountStr === amt.toString()
                        ? "bg-emerald-600 text-white border border-emerald-500 shadow-md shadow-emerald-600/30"
                        : "bg-zinc-800/80 hover:bg-zinc-800 text-zinc-300 border border-zinc-700/60"
                    }`}
                  >
                    ${amt}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Amount */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-zinc-300 uppercase tracking-wider">
                Or Custom Amount ($5 – $1,000)
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 font-mono font-bold">
                  $
                </span>
                <input
                  type="number"
                  min="5"
                  max="1000"
                  step="1"
                  value={customAmountStr}
                  onChange={handleCustomAmountChange}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl pl-8 pr-4 py-2.5 text-sm font-mono text-zinc-100 focus:outline-none focus:border-emerald-500"
                  placeholder="20"
                />
              </div>
            </div>

            {topUpError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{topUpError}</span>
              </div>
            )}

            <div className="p-3 rounded-xl bg-zinc-950/60 border border-zinc-800 text-[11px] text-zinc-400 space-y-1">
              <span className="font-semibold text-zinc-300">How it works:</span>
              <p>
                1. Submit request to generate your Order ID.
                <br />
                2. Transfer payment and open a Discord support ticket.
                <br />
                3. Admin verifies payment and credits your wallet.
              </p>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowTopUpModal(false)}
                className="flex-1 py-2.5 rounded-xl text-xs font-medium text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateTopUp}
                disabled={isSubmittingTopUp}
                className="flex-1 py-2.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-600/30 cursor-pointer"
              >
                {isSubmittingTopUp ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Creating request...</span>
                  </>
                ) : (
                  <span>Request Top-Up (${topUpAmountDollars.toFixed(2)})</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
