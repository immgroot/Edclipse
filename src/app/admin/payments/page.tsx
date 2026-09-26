"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  CreditCard,
  Plus,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertCircle,
  Shield,
  Layers,
  Eye,
  Edit2,
  Ban,
  Wallet,
  BookOpen,
  Calendar,
  X,
  Clock,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";

interface PaymentRecord {
  id: string;
  orderNumber?: string | null;
  userId: string | null;
  courseId?: string | null;
  offerId?: string | null;
  amountMinor: number;
  currency: string;
  purpose: string;
  status: string;
  paymentMethod: string;
  externalReference?: string | null;
  notes?: string | null;
  voidReason?: string | null;
  voidedAt?: string | null;
  rejectionReason?: string | null;
  rejectedAt?: string | null;
  verifiedAt: string | null;
  offerNameSnapshot?: string | null;
  durationDaysSnapshot?: number | null;
  allowanceSnapshot?: number | null;
  loyaltyBonusSnapshot?: number | null;
  createdAt: string;
  user?: {
    id: string;
    name: string;
    email: string;
    walletBalanceMinor?: number;
  } | null;
  course?: {
    id: string;
    title: string;
    slug: string;
  } | null;
}

interface UserOption {
  id: string;
  name: string;
  email: string;
  walletBalanceMinor?: number;
}

interface CourseOption {
  id: string;
  title: string;
  priceMinor: number;
}

interface OfferOption {
  id: string;
  name: string;
  durationDays: number;
  baseAllowance: number;
  bonusAllowance: number;
  priceMinor: number;
}

export default function AdminPaymentsPage() {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [usersList, setUsersList] = useState<UserOption[]>([]);
  const [coursesList, setCoursesList] = useState<CourseOption[]>([]);
  const [offersList, setOffersList] = useState<OfferOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Search filter
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Record payment modal
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  // Record payment form fields
  const [selectedUserId, setSelectedUserId] = useState("");
  const [paymentPurpose, setPaymentPurpose] = useState<"WALLET_CREDIT" | "COURSE_PURCHASE" | "SUBSCRIPTION_PURCHASE" | "MANUAL">("WALLET_CREDIT");
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [selectedOfferId, setSelectedOfferId] = useState("");
  const [amountDollars, setAmountDollars] = useState("50.00");
  const [paymentMethod, setPaymentMethod] = useState("BANK_TRANSFER");
  const [externalReference, setExternalReference] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [durationDays, setDurationDays] = useState(90);

  // View modal state
  const [viewPayment, setViewPayment] = useState<PaymentRecord | null>(null);

  // Edit modal state
  const [editPayment, setEditPayment] = useState<PaymentRecord | null>(null);
  const [editAmountDollars, setEditAmountDollars] = useState("");
  const [editPaymentMethod, setEditPaymentMethod] = useState("");
  const [editReference, setEditReference] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);
  const [editError, setEditError] = useState("");

  // Void modal state
  const [voidPayment, setVoidPayment] = useState<PaymentRecord | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [isVoiding, setIsVoiding] = useState(false);
  const [voidError, setVoidError] = useState("");

  // Verification & Rejection state
  const [isVerifyingPayment, setIsVerifyingPayment] = useState<string | null>(null);
  const [rejectPaymentModal, setRejectPaymentModal] = useState<PaymentRecord | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [isRejectingPayment, setIsRejectingPayment] = useState(false);
  const [rejectError, setRejectError] = useState("");
  const [actionNotice, setActionNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadData = async () => {
    try {
      setIsLoading(true);
      const [paymentsRes, usersRes, coursesRes, offersRes] = await Promise.all([
        fetch("/api/admin/payments", { cache: "no-store" }),
        fetch("/api/admin/users", { cache: "no-store" }),
        fetch("/api/admin/courses", { cache: "no-store" }),
        fetch("/api/admin/offers", { cache: "no-store" }).catch(() => null),
      ]);

      if (paymentsRes.ok) {
        const pData = await paymentsRes.json();
        setPayments(pData.payments || []);
      }

      if (usersRes.ok) {
        const uData = await usersRes.json();
        setUsersList(uData.users || []);
        if (uData.users?.length > 0 && !selectedUserId) {
          setSelectedUserId(uData.users[0].id);
        }
      }

      if (coursesRes.ok) {
        const cData = await coursesRes.json();
        setCoursesList(cData.courses || []);
        if (cData.courses?.length > 0 && !selectedCourseId) {
          setSelectedCourseId(cData.courses[0].id);
        }
      }

      if (offersRes && offersRes.ok) {
        const oData = await offersRes.json();
        setOffersList(oData.offers || []);
        if (oData.offers?.length > 0 && !selectedOfferId) {
          setSelectedOfferId(oData.offers[0].id);
        }
      }
    } catch (err) {
      console.error("Failed to load payments data:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handlePurposeChange = (purpose: typeof paymentPurpose) => {
    setPaymentPurpose(purpose);
    setSubmitError("");

    if (purpose === "WALLET_CREDIT") {
      setAmountDollars("50.00");
    } else if (purpose === "COURSE_PURCHASE") {
      const found = coursesList.find((c) => c.id === selectedCourseId) || coursesList[0];
      if (found && found.priceMinor > 0) {
        setAmountDollars((found.priceMinor / 100).toFixed(2));
      } else {
        setAmountDollars("49.00");
      }
    } else if (purpose === "SUBSCRIPTION_PURCHASE") {
      const foundOffer = offersList.find((o) => o.id === selectedOfferId) || offersList[0];
      if (foundOffer && foundOffer.priceMinor > 0) {
        setAmountDollars((foundOffer.priceMinor / 100).toFixed(2));
      } else {
        setAmountDollars("19.00");
      }
    }
  };

  const handleCourseChange = (courseId: string) => {
    setSelectedCourseId(courseId);
    if (paymentPurpose === "COURSE_PURCHASE") {
      const found = coursesList.find((c) => c.id === courseId);
      if (found && found.priceMinor > 0) {
        setAmountDollars((found.priceMinor / 100).toFixed(2));
      }
    }
  };

  const handleOfferChange = (offerId: string) => {
    setSelectedOfferId(offerId);
    if (paymentPurpose === "SUBSCRIPTION_PURCHASE") {
      const found = offersList.find((o) => o.id === offerId);
      if (found && found.priceMinor > 0) {
        setAmountDollars((found.priceMinor / 100).toFixed(2));
      }
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const amountMinor = Math.round(parseFloat(amountDollars) * 100);
    if (isNaN(amountMinor) || amountMinor < 0) {
      setSubmitError("Please enter a valid payment amount.");
      return;
    }

    setIsSubmitting(true);
    setSubmitError("");

    try {
      const payload: any = {
        userId: selectedUserId,
        purpose: paymentPurpose,
        amountMinor,
        paymentMethod,
        externalReference: externalReference.trim() || undefined,
        notes: paymentNotes.trim() || undefined,
      };

      if (paymentPurpose === "COURSE_PURCHASE") {
        payload.courseId = selectedCourseId;
        payload.durationDays = Number(durationDays) || 90;
      } else if (paymentPurpose === "SUBSCRIPTION_PURCHASE") {
        payload.offerId = selectedOfferId || undefined;
        payload.durationDays = Number(durationDays) || 45;
      }

      const res = await fetch("/api/admin/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || "Failed to record payment.");
        setIsSubmitting(false);
        return;
      }

      setIsRecordModalOpen(false);
      setExternalReference("");
      setPaymentNotes("");
      loadData();
    } catch {
      setSubmitError("Connection error while recording payment.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Edit Payment Handlers
  const openEditModal = (p: PaymentRecord) => {
    setEditPayment(p);
    setEditAmountDollars((p.amountMinor / 100).toFixed(2));
    setEditPaymentMethod(p.paymentMethod);
    setEditReference(p.externalReference || "");
    setEditNotes(p.notes || "");
    setEditError("");
  };

  const handleUpdatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPayment || isUpdating) return;

    const amountMinor = Math.round(parseFloat(editAmountDollars) * 100);
    if (isNaN(amountMinor) || amountMinor < 0) {
      setEditError("Please enter a valid amount.");
      return;
    }

    setIsUpdating(true);
    setEditError("");

    try {
      const res = await fetch(`/api/admin/payments/${editPayment.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountMinor,
          paymentMethod: editPaymentMethod,
          externalReference: editReference.trim() || null,
          notes: editNotes.trim() || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setEditError(data.error || "Failed to update payment.");
        setIsUpdating(false);
        return;
      }

      setEditPayment(null);
      loadData();
    } catch {
      setEditError("Connection error while updating payment.");
    } finally {
      setIsUpdating(false);
    }
  };

  // Void Payment Handlers
  const openVoidModal = (p: PaymentRecord) => {
    setVoidPayment(p);
    setVoidReason("");
    setVoidError("");
  };

  const handleVoidPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidPayment || isVoiding) return;

    if (!voidReason.trim()) {
      setVoidError("A void reason is required.");
      return;
    }

    setIsVoiding(true);
    setVoidError("");

    try {
      const res = await fetch(`/api/admin/payments/${voidPayment.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: voidReason.trim() }),
      });

      const data = await res.json();
      if (!res.ok) {
        setVoidError(data.error || "Failed to void payment.");
        setIsVoiding(false);
        return;
      }

      setVoidPayment(null);
      loadData();
    } catch {
      setVoidError("Connection error while voiding payment.");
    } finally {
      setIsVoiding(false);
    }
  };

  const handleVerifyPayment = async (paymentId: string) => {
    if (isVerifyingPayment) return;
    setIsVerifyingPayment(paymentId);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/admin/payments/${paymentId}/verify`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({
          type: "success",
          text: `Payment verified successfully! Subscription activated for ${data.subscriptionPeriod?.durationDays || 45} days.`,
        });
        await loadData();
        if (viewPayment?.id === paymentId) {
          setViewPayment(null);
        }
      } else {
        setActionNotice({
          type: "error",
          text: data.error || "Failed to verify payment.",
        });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error verifying payment." });
    } finally {
      setIsVerifyingPayment(null);
    }
  };

  const handleRejectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectPaymentModal || isRejectingPayment) return;
    if (!rejectReason.trim()) {
      setRejectError("A rejection reason is required.");
      return;
    }
    setIsRejectingPayment(true);
    setRejectError("");
    try {
      const res = await fetch(`/api/admin/payments/${rejectPaymentModal.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({
          type: "success",
          text: `Payment ${rejectPaymentModal.orderNumber || rejectPaymentModal.id} has been rejected.`,
        });
        setRejectPaymentModal(null);
        setRejectReason("");
        await loadData();
        if (viewPayment?.id === rejectPaymentModal.id) {
          setViewPayment(null);
        }
      } else {
        setRejectError(data.error || "Failed to reject payment.");
      }
    } catch {
      setRejectError("Network error rejecting payment.");
    } finally {
      setIsRejectingPayment(false);
    }
  };

  // Filtered Payments
  const filteredPayments = payments.filter((p) => {
    if (statusFilter !== "ALL") {
      if (statusFilter === "VERIFIED") {
        if (!["VERIFIED", "MANUALLY_VERIFIED", "COMPLETED", "PAID"].includes(p.status)) return false;
      } else if (p.status !== statusFilter) {
        return false;
      }
    }
    if (!searchQuery.trim()) return true;

    const query = searchQuery.toLowerCase();
    const studentName = p.user?.name?.toLowerCase() || "";
    const studentEmail = p.user?.email?.toLowerCase() || "";
    const courseTitle = p.course?.title?.toLowerCase() || "";
    const offerTitle = p.offerNameSnapshot?.toLowerCase() || "";
    const orderNum = p.orderNumber?.toLowerCase() || "";
    const ref = p.externalReference?.toLowerCase() || "";
    const notes = p.notes?.toLowerCase() || "";
    const purpose = p.purpose?.toLowerCase() || "";

    return (
      studentName.includes(query) ||
      studentEmail.includes(query) ||
      courseTitle.includes(query) ||
      offerTitle.includes(query) ||
      orderNum.includes(query) ||
      ref.includes(query) ||
      notes.includes(query) ||
      purpose.includes(query)
    );
  });

  const totalCollectedMinor = payments
    .filter((p) => p.status !== "VOIDED" && p.status !== "REJECTED")
    .reduce((acc, p) => acc + (p.amountMinor || 0), 0);

  const totalVoidedCount = payments.filter((p) => p.status === "VOIDED").length;
  const totalAwaitingCount = payments.filter((p) => p.status === "AWAITING_PAYMENT" || p.status === "UNDER_REVIEW").length;

  return (
    <div className="space-y-8 animate-fade-in max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-800">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-amber-400 uppercase tracking-wider mb-1">
            <Shield className="w-3.5 h-3.5" />
            <span>Platform Billing &amp; Financial Ledger</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
            Payments &amp; Paid Grants
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Manage verified student payments, student wallet credits, paid course purchases, and membership grants.
          </p>
        </div>

        <button
          onClick={() => {
            setIsRecordModalOpen(true);
            setSubmitError("");
          }}
          className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-2 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>+ Record Payment</span>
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

      {/* Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl">
          <span className="text-[11px] font-medium text-zinc-400 uppercase tracking-wider">
            Total Payments
          </span>
          <div className="text-2xl font-extrabold text-zinc-100 mt-1 font-mono">
            {payments.length}
            {totalVoidedCount > 0 && (
              <span className="text-xs font-normal text-rose-400 ml-2">
                ({totalVoidedCount} voided)
              </span>
            )}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl">
          <span className="text-[11px] font-medium text-emerald-400 uppercase tracking-wider">
            Net Value Verified
          </span>
          <div className="text-2xl font-extrabold text-emerald-400 mt-1 font-mono">
            ${(totalCollectedMinor / 100).toFixed(2)}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl">
          <span className="text-[11px] font-medium text-amber-400 uppercase tracking-wider">
            Awaiting Verification
          </span>
          <div className="text-2xl font-extrabold text-amber-400 mt-1 font-mono">
            {totalAwaitingCount}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl">
          <span className="text-[11px] font-medium text-violet-400 uppercase tracking-wider">
            Integrity Model
          </span>
          <div className="text-xs font-semibold text-zinc-200 mt-2">
            Isolated Wallet &amp; Subscriptions
          </div>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-zinc-900/60 border border-zinc-800 p-3 rounded-2xl">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by student, course, order #, ref..."
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 transition-colors"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <span className="text-[11px] text-zinc-400 font-medium">Status:</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-1.5 text-xs text-zinc-200 focus:border-amber-500 transition-colors"
          >
            <option value="ALL">All Statuses</option>
            <option value="AWAITING_PAYMENT">Awaiting Payment</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="VERIFIED">Verified / Completed</option>
            <option value="REJECTED">Rejected</option>
            <option value="VOIDED">Voided</option>
          </select>

          <button
            onClick={loadData}
            title="Refresh payments"
            className="p-2 bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 rounded-xl text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Payments History Table */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-900/90 border-b border-zinc-800 text-zinc-400 uppercase font-mono text-[10px] tracking-wider">
              <tr>
                <th className="py-3.5 px-4 font-semibold">Student</th>
                <th className="py-3.5 px-4 font-semibold">Purpose</th>
                <th className="py-3.5 px-4 font-semibold">Target / Item</th>
                <th className="py-3.5 px-4 font-semibold">Amount</th>
                <th className="py-3.5 px-4 font-semibold">Method</th>
                <th className="py-3.5 px-4 font-semibold">Reference</th>
                <th className="py-3.5 px-4 font-semibold">Date</th>
                <th className="py-3.5 px-4 font-semibold">Status</th>
                <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {isLoading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-zinc-500">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-zinc-400" />
                    <span>Loading payment records...</span>
                  </td>
                </tr>
              ) : filteredPayments.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-zinc-500">
                    No payment records found matching your filters.
                  </td>
                </tr>
              ) : (
                filteredPayments.map((p) => {
                  const isVoided = p.status === "VOIDED";

                  return (
                    <tr
                      key={p.id}
                      className={`hover:bg-zinc-900/50 transition-colors ${
                        isVoided ? "opacity-60 bg-rose-950/5" : ""
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-zinc-200 block">
                              {p.user?.name || "Anonymized / Deleted"}
                            </span>
                            {p.orderNumber && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/10 text-amber-300 border border-amber-500/30">
                                {p.orderNumber}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-zinc-500 font-mono">
                            {p.user?.email || "—"}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        {p.purpose === "WALLET_CREDIT" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-amber-500/10 text-amber-300 border border-amber-500/30">
                            <Wallet className="w-3 h-3" />
                            <span>Wallet Credit</span>
                          </span>
                        )}
                        {p.purpose === "COURSE_PURCHASE" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-violet-500/10 text-violet-300 border border-violet-500/30">
                            <BookOpen className="w-3 h-3" />
                            <span>Course Buy</span>
                          </span>
                        )}
                        {p.purpose === "SUBSCRIPTION_PURCHASE" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                            <Calendar className="w-3 h-3" />
                            <span>Subscription</span>
                          </span>
                        )}
                        {(!p.purpose || p.purpose === "MANUAL") && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-zinc-800 text-zinc-300 border border-zinc-700">
                            <CreditCard className="w-3 h-3" />
                            <span>Manual</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-zinc-300">
                        {p.offerNameSnapshot ? (
                          <div>
                            <span className="font-medium text-violet-300 block">{p.offerNameSnapshot}</span>
                            <span className="text-[10px] text-zinc-500 font-mono">
                              {p.durationDaysSnapshot}d • {p.allowanceSnapshot} courses
                            </span>
                          </div>
                        ) : p.course?.title ? (
                          <span className="font-medium text-zinc-200">{p.course.title}</span>
                        ) : p.purpose === "WALLET_CREDIT" ? (
                          <span className="text-zinc-400 italic">Student Wallet Balance</span>
                        ) : (
                          <span className="text-zinc-500">General Ledger</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 font-mono font-bold">
                        <span
                          className={
                            isVoided || p.status === "REJECTED"
                              ? "line-through text-zinc-500"
                              : "text-emerald-400"
                          }
                        >
                          ${(p.amountMinor / 100).toFixed(2)} {p.currency}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-zinc-800 text-zinc-300 border border-zinc-700">
                          {p.paymentMethod}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 font-mono text-[11px] text-zinc-400">
                        {p.externalReference || "—"}
                      </td>

                      <td className="py-3.5 px-4 font-mono text-zinc-400">
                        {new Date(p.createdAt).toLocaleDateString()}
                      </td>

                      <td className="py-3.5 px-4">
                        {isVoided ? (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/30"
                            title={p.voidReason ? `Reason: ${p.voidReason}` : "Voided payment"}
                          >
                            <Ban className="w-3 h-3" />
                            <span>VOIDED</span>
                          </span>
                        ) : p.status === "REJECTED" ? (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/30"
                            title={p.rejectionReason ? `Reason: ${p.rejectionReason}` : "Rejected order"}
                          >
                            <AlertCircle className="w-3 h-3" />
                            <span>REJECTED</span>
                          </span>
                        ) : p.status === "AWAITING_PAYMENT" ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30 animate-pulse">
                            <Clock className="w-3 h-3" />
                            <span>AWAITING PAYMENT</span>
                          </span>
                        ) : p.status === "UNDER_REVIEW" ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/30">
                            <Clock className="w-3 h-3" />
                            <span>UNDER REVIEW</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>VERIFIED</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setViewPayment(p)}
                            title="View Details"
                            className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {(p.status === "AWAITING_PAYMENT" || p.status === "UNDER_REVIEW") && (
                            <>
                              <button
                                onClick={() => handleVerifyPayment(p.id)}
                                disabled={Boolean(isVerifyingPayment)}
                                title="Verify Payment & Activate Subscription"
                                className="p-1.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/80 text-emerald-300 hover:text-emerald-200 border border-emerald-700/50 transition-colors cursor-pointer"
                              >
                                {isVerifyingPayment === p.id ? (
                                  <span className="w-3.5 h-3.5 border-2 border-emerald-300/40 border-t-emerald-300 rounded-full animate-spin" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                                )}
                              </button>

                              <button
                                onClick={() => {
                                  setRejectPaymentModal(p);
                                  setRejectReason("");
                                  setRejectError("");
                                }}
                                disabled={Boolean(isVerifyingPayment)}
                                title="Reject Payment Request"
                                className="p-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 hover:text-rose-200 border border-rose-800/40 transition-colors cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5 text-rose-400" />
                              </button>
                            </>
                          )}

                          {p.status !== "AWAITING_PAYMENT" && p.status !== "UNDER_REVIEW" && (
                            <>
                              <button
                                onClick={() => openEditModal(p)}
                                disabled={isVoided}
                                title={isVoided ? "Cannot edit voided payment" : "Edit Safe Fields"}
                                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>

                              <button
                                onClick={() => openVoidModal(p)}
                                disabled={isVoided}
                                title={isVoided ? "Payment already voided" : "Void Payment"}
                                className="p-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 hover:text-rose-200 border border-rose-800/40 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Payment Modal */}
      <Modal
        isOpen={isRecordModalOpen}
        onClose={() => setIsRecordModalOpen(false)}
        title="Record Payment & Choose Purpose"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4 text-xs">
          {/* Purpose Selector */}
          <div>
            <label className="block text-zinc-400 font-medium mb-1.5">
              Payment Purpose
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => handlePurposeChange("WALLET_CREDIT")}
                className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                  paymentPurpose === "WALLET_CREDIT"
                    ? "bg-amber-500/10 border-amber-500 text-amber-300 font-semibold"
                    : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Wallet className="w-4 h-4 mx-auto mb-1 text-amber-400" />
                <span className="block text-[11px]">Wallet Credit</span>
              </button>

              <button
                type="button"
                onClick={() => handlePurposeChange("COURSE_PURCHASE")}
                className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                  paymentPurpose === "COURSE_PURCHASE"
                    ? "bg-violet-500/10 border-violet-500 text-violet-300 font-semibold"
                    : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <BookOpen className="w-4 h-4 mx-auto mb-1 text-violet-400" />
                <span className="block text-[11px]">Course Buy</span>
              </button>

              <button
                type="button"
                onClick={() => handlePurposeChange("SUBSCRIPTION_PURCHASE")}
                className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                  paymentPurpose === "SUBSCRIPTION_PURCHASE"
                    ? "bg-emerald-500/10 border-emerald-500 text-emerald-300 font-semibold"
                    : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Calendar className="w-4 h-4 mx-auto mb-1 text-emerald-400" />
                <span className="block text-[11px]">Subscription</span>
              </button>

              <button
                type="button"
                onClick={() => handlePurposeChange("MANUAL")}
                className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                  paymentPurpose === "MANUAL"
                    ? "bg-zinc-800 border-zinc-500 text-zinc-200 font-semibold"
                    : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <CreditCard className="w-4 h-4 mx-auto mb-1 text-zinc-400" />
                <span className="block text-[11px]">Manual / Other</span>
              </button>
            </div>

            {/* Purpose explanation */}
            <div className="mt-2 p-2 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-400">
              {paymentPurpose === "WALLET_CREDIT" && (
                <p>
                  Adds funds directly to the student&apos;s wallet balance. <strong>Does not modify course enrollments or touch subscription allowances.</strong>
                </p>
              )}
              {paymentPurpose === "COURSE_PURCHASE" && (
                <p>
                  Grants paid access to the selected course (<code>enrollmentType: &quot;PAID&quot;</code>, <code>consumesFreeSlot: false</code>). <strong>Does not consume free course allowance.</strong>
                </p>
              )}
              {paymentPurpose === "SUBSCRIPTION_PURCHASE" && (
                <p>
                  Activates or renews the student&apos;s platform membership period and sets their included course allowance snapshot.
                </p>
              )}
              {paymentPurpose === "MANUAL" && (
                <p>
                  Records a general manual payment entry in the financial ledger without modifying enrollments or subscriptions.
                </p>
              )}
            </div>
          </div>

          {/* Student Selector */}
          <div>
            <label className="block text-zinc-400 font-medium mb-1">
              Select Student
            </label>
            <select
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              required
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 transition-colors"
            >
              {usersList.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.email})
                </option>
              ))}
            </select>
          </div>

          {/* Course Selector (Only when COURSE_PURCHASE) */}
          {paymentPurpose === "COURSE_PURCHASE" && (
            <div>
              <label className="block text-zinc-400 font-medium mb-1">
                Select Course to Grant
              </label>
              <select
                value={selectedCourseId}
                onChange={(e) => handleCourseChange(e.target.value)}
                required
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-violet-500 rounded-xl px-3 py-2 text-zinc-100 transition-colors"
              >
                {coursesList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} {c.priceMinor > 0 ? `($${(c.priceMinor / 100).toFixed(2)})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Offer Selector (Only when SUBSCRIPTION_PURCHASE) */}
          {paymentPurpose === "SUBSCRIPTION_PURCHASE" && (
            <div>
              <label className="block text-zinc-400 font-medium mb-1">
                Select Subscription Plan / Offer
              </label>
              <select
                value={selectedOfferId}
                onChange={(e) => handleOfferChange(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-500 rounded-xl px-3 py-2 text-zinc-100 transition-colors"
              >
                {offersList.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.durationDays} days, {o.baseAllowance + o.bonusAllowance} courses, ${((o.priceMinor || 0) / 100).toFixed(2)})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Amount & Method */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-zinc-400 font-medium mb-1">
                Amount (USD $)
              </label>
              <input
                type="number"
                step="0.01"
                value={amountDollars}
                onChange={(e) => setAmountDollars(e.target.value)}
                required
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 font-mono transition-colors"
              />
            </div>

            <div>
              <label className="block text-zinc-400 font-medium mb-1">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 transition-colors"
              >
                <option value="BANK_TRANSFER">Bank Transfer / Wire</option>
                <option value="CASH">Cash</option>
                <option value="PAYPAL">PayPal</option>
                <option value="STRIPE">Stripe</option>
                <option value="CRYPTO">Cryptocurrency</option>
                <option value="WALLET">Wallet Balance</option>
                <option value="OTHER">Other Manual</option>
              </select>
            </div>
          </div>

          {/* Duration Days (for courses or subscriptions) */}
          {(paymentPurpose === "COURSE_PURCHASE" || paymentPurpose === "SUBSCRIPTION_PURCHASE") && (
            <div>
              <label className="block text-zinc-400 font-medium mb-1">
                Access Duration (Days)
              </label>
              <input
                type="number"
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                min={1}
                max={3650}
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 transition-colors"
              />
            </div>
          )}

          {/* External Reference */}
          <div>
            <label className="block text-zinc-400 font-medium mb-1">
              External Ref / Receipt #
            </label>
            <input
              type="text"
              value={externalReference}
              onChange={(e) => setExternalReference(e.target.value)}
              placeholder="e.g. TXN-948275 / Receipt #402"
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 placeholder:text-zinc-600 transition-colors"
            />
          </div>

          {/* Notes */}
          <div>
            <label className="block text-zinc-400 font-medium mb-1">
              Notes
            </label>
            <input
              type="text"
              value={paymentNotes}
              onChange={(e) => setPaymentNotes(e.target.value)}
              placeholder="e.g. Verified by Admin via wire transfer receipt"
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 placeholder:text-zinc-600 transition-colors"
            />
          </div>

          {submitError && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsRecordModalOpen(false)}
              className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? "Recording..." : "Record Payment"}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Payment Modal */}
      {viewPayment && (
        <Modal
          isOpen={Boolean(viewPayment)}
          onClose={() => setViewPayment(null)}
          title="Payment Details"
        >
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400 font-mono text-[11px]">Payment ID:</span>
                <span className="font-mono text-zinc-300 select-all">{viewPayment.id}</span>
              </div>
              {viewPayment.orderNumber && (
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400 font-mono text-[11px]">Order #:</span>
                  <span className="font-mono font-bold text-amber-300 select-all">{viewPayment.orderNumber}</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Student:</span>
                <span className="font-medium text-zinc-100">
                  {viewPayment.user?.name || "Anonymized"} ({viewPayment.user?.email || "—"})
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Purpose:</span>
                <span className="font-semibold text-amber-300">{viewPayment.purpose}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Amount:</span>
                <span className="font-mono font-bold text-emerald-400 text-sm">
                  ${(viewPayment.amountMinor / 100).toFixed(2)} {viewPayment.currency}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Method:</span>
                <span className="font-mono text-zinc-200">{viewPayment.paymentMethod}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">External Ref:</span>
                <span className="font-mono text-zinc-300">{viewPayment.externalReference || "—"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Recorded Date:</span>
                <span className="font-mono text-zinc-400">
                  {new Date(viewPayment.createdAt).toLocaleString()}
                </span>
              </div>
              {viewPayment.verifiedAt && (
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">Verified Date:</span>
                  <span className="font-mono text-emerald-400">
                    {new Date(viewPayment.verifiedAt).toLocaleString()}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Status:</span>
                <span
                  className={`font-semibold ${
                    viewPayment.status === "VOIDED" || viewPayment.status === "REJECTED"
                      ? "text-rose-400 font-mono"
                      : viewPayment.status === "AWAITING_PAYMENT"
                      ? "text-amber-400 font-mono"
                      : "text-emerald-400"
                  }`}
                >
                  {viewPayment.status}
                </span>
              </div>
            </div>

            {viewPayment.offerNameSnapshot && (
              <div className="p-3 rounded-xl bg-violet-950/20 border border-violet-800/40 space-y-1">
                <span className="text-violet-300 font-semibold block">Membership Plan Snapshot:</span>
                <p className="text-zinc-200 font-medium">{viewPayment.offerNameSnapshot}</p>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-400 font-mono pt-1">
                  <span>Duration: {viewPayment.durationDaysSnapshot} Days</span>
                  <span>Allowance: {viewPayment.allowanceSnapshot} Courses</span>
                </div>
              </div>
            )}

            {viewPayment.course && (
              <div className="p-3 rounded-xl bg-violet-950/20 border border-violet-800/40 space-y-1">
                <span className="text-violet-300 font-semibold block">Associated Course:</span>
                <p className="text-zinc-200">{viewPayment.course.title}</p>
              </div>
            )}

            {viewPayment.notes && (
              <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1">
                <span className="text-zinc-400 font-medium block">Notes:</span>
                <p className="text-zinc-300">{viewPayment.notes}</p>
              </div>
            )}

            {viewPayment.status === "REJECTED" && (
              <div className="p-3 rounded-xl bg-rose-950/20 border border-rose-800/40 space-y-1">
                <div className="flex items-center gap-1.5 text-rose-400 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>Rejection Information</span>
                </div>
                <p className="text-zinc-300">
                  Reason: <strong>{viewPayment.rejectionReason || "None provided"}</strong>
                </p>
                {viewPayment.rejectedAt && (
                  <p className="text-zinc-500 text-[11px] font-mono">
                    Rejected At: {new Date(viewPayment.rejectedAt).toLocaleString()}
                  </p>
                )}
              </div>
            )}

            {viewPayment.status === "VOIDED" && (
              <div className="p-3 rounded-xl bg-rose-950/20 border border-rose-800/40 space-y-1">
                <div className="flex items-center gap-1.5 text-rose-400 font-semibold">
                  <Ban className="w-3.5 h-3.5" />
                  <span>Void Information</span>
                </div>
                <p className="text-zinc-300">
                  Reason: <strong>{viewPayment.voidReason || "None provided"}</strong>
                </p>
                {viewPayment.voidedAt && (
                  <p className="text-zinc-500 text-[11px] font-mono">
                    Voided At: {new Date(viewPayment.voidedAt).toLocaleString()}
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-zinc-800">
              {(viewPayment.status === "AWAITING_PAYMENT" || viewPayment.status === "UNDER_REVIEW") ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleVerifyPayment(viewPayment.id)}
                    disabled={Boolean(isVerifyingPayment)}
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isVerifyingPayment === viewPayment.id ? (
                      <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    <span>Verify &amp; Activate</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setRejectPaymentModal(viewPayment);
                      setRejectReason("");
                      setRejectError("");
                    }}
                    disabled={Boolean(isVerifyingPayment)}
                    className="px-3.5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <X className="w-4 h-4" />
                    <span>Reject</span>
                  </button>
                </div>
              ) : <div />}

              <button
                type="button"
                onClick={() => setViewPayment(null)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Reject Payment Modal */}
      {rejectPaymentModal && (
        <Modal
          isOpen={Boolean(rejectPaymentModal)}
          onClose={() => setRejectPaymentModal(null)}
          title="Reject Payment Request"
          maxWidth="max-w-md"
        >
          <form onSubmit={handleRejectPayment} className="p-6 space-y-4">
            <p className="text-xs text-zinc-300 leading-relaxed">
              Reject external payment request for{" "}
              <strong className="text-zinc-100">{rejectPaymentModal.user?.name || "Student"}</strong>{" "}
              ({rejectPaymentModal.orderNumber || rejectPaymentModal.id}).
            </p>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Rejection Reason <span className="text-rose-400">*</span>
              </label>
              <textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Payment not received in Discord support ticket, incorrect transaction ID..."
                rows={4}
                required
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-rose-500 transition-colors resize-y"
              />
            </div>

            {rejectError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{rejectError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setRejectPaymentModal(null)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isRejectingPayment}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-rose-600/20 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isRejectingPayment ? (
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <X className="w-3.5 h-3.5" />
                    <span>Confirm Rejection</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Payment Modal */}
      {editPayment && (
        <Modal
          isOpen={Boolean(editPayment)}
          onClose={() => setEditPayment(null)}
          title="Edit Payment Details"
        >
          <form onSubmit={handleUpdatePayment} className="space-y-4 text-xs">
            <p className="text-zinc-400 text-[11px]">
              You can modify safe administrative payment fields (amount, payment method, reference, notes). Core relations remain immutable.
            </p>

            <div>
              <label className="block text-zinc-400 font-medium mb-1">
                Amount (USD $)
              </label>
              <input
                type="number"
                step="0.01"
                value={editAmountDollars}
                onChange={(e) => setEditAmountDollars(e.target.value)}
                required
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 font-mono transition-colors"
              />
            </div>

            <div>
              <label className="block text-zinc-400 font-medium mb-1">
                Payment Method
              </label>
              <select
                value={editPaymentMethod}
                onChange={(e) => setEditPaymentMethod(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 transition-colors"
              >
                <option value="BANK_TRANSFER">Bank Transfer / Wire</option>
                <option value="CASH">Cash</option>
                <option value="PAYPAL">PayPal</option>
                <option value="STRIPE">Stripe</option>
                <option value="CRYPTO">Cryptocurrency</option>
                <option value="WALLET">Wallet Balance</option>
                <option value="OTHER">Other Manual</option>
              </select>
            </div>

            <div>
              <label className="block text-zinc-400 font-medium mb-1">
                External Reference / Receipt #
              </label>
              <input
                type="text"
                value={editReference}
                onChange={(e) => setEditReference(e.target.value)}
                placeholder="TXN or receipt number"
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 transition-colors"
              />
            </div>

            <div>
              <label className="block text-zinc-400 font-medium mb-1">
                Notes
              </label>
              <input
                type="text"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Administrative notes"
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 transition-colors"
              />
            </div>

            {editError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
                {editError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditPayment(null)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isUpdating}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
              >
                {isUpdating ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Void Payment Modal */}
      {voidPayment && (
        <Modal
          isOpen={Boolean(voidPayment)}
          onClose={() => setVoidPayment(null)}
          title="Void Payment & Reverse Grants"
        >
          <form onSubmit={handleVoidPayment} className="space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 space-y-2">
              <div className="flex items-center gap-2 font-bold">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>Financial Ledger Reversal Warning</span>
              </div>
              <p>
                Voiding this payment will mark its status as <strong>VOIDED</strong>.
                {voidPayment.purpose === "WALLET_CREDIT" && (
                  <span> Dependent wallet credit ($${(voidPayment.amountMinor / 100).toFixed(2)}) will be safely reversed from student&apos;s wallet ledger.</span>
                )}
                {voidPayment.purpose === "COURSE_PURCHASE" && (
                  <span> Any course access granted by this payment will be automatically revoked.</span>
                )}
                {voidPayment.purpose === "SUBSCRIPTION_PURCHASE" && (
                  <span> The associated subscription period will be cancelled and membership expired.</span>
                )}
              </p>
              <p className="text-[11px] text-zinc-400">
                Payment records are never hard-deleted; a full audit history is preserved.
              </p>
            </div>

            <div>
              <label className="block text-zinc-300 font-medium mb-1">
                Void Reason (Required)
              </label>
              <textarea
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                required
                rows={3}
                placeholder="e.g. Student requested bank refund / chargeback / mistaken duplicate entry"
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-rose-500 rounded-xl p-3 text-zinc-100 placeholder:text-zinc-600 transition-colors"
              />
            </div>

            {voidError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
                {voidError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVoidPayment(null)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isVoiding || !voidReason.trim()}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl shadow-lg shadow-rose-600/20 transition-all cursor-pointer disabled:opacity-50"
              >
                {isVoiding ? "Voiding..." : "Confirm Void"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
