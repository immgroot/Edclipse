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
  ExternalLink,
  Shield,
  Layers,
  ArrowRight,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";

interface PaymentRecord {
  id: string;
  userId: string;
  courseId?: string | null;
  amountMinor: number;
  currency: string;
  status: string;
  paymentMethod: string;
  externalReference?: string | null;
  notes?: string | null;
  verifiedAt: string | null;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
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
}

interface CourseOption {
  id: string;
  title: string;
  priceMinor: number;
}

export default function AdminPaymentsPage() {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [usersList, setUsersList] = useState<UserOption[]>([]);
  const [coursesList, setCoursesList] = useState<CourseOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  // Record payment form
  const [selectedUserId, setSelectedUserId] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [amountDollars, setAmountDollars] = useState("49.00");
  const [paymentMethod, setPaymentMethod] = useState("BANK_TRANSFER");
  const [externalReference, setExternalReference] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [durationDays, setDurationDays] = useState(90);

  const loadData = async () => {
    try {
      setIsLoading(true);
      const [paymentsRes, usersRes, coursesRes] = await Promise.all([
        fetch("/api/admin/payments", { cache: "no-store" }),
        fetch("/api/admin/users", { cache: "no-store" }),
        fetch("/api/admin/courses", { cache: "no-store" }),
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
          if (cData.courses[0].priceMinor > 0) {
            setAmountDollars((cData.courses[0].priceMinor / 100).toFixed(2));
          }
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

  const handleCourseChange = (courseId: string) => {
    setSelectedCourseId(courseId);
    const found = coursesList.find((c) => c.id === courseId);
    if (found && found.priceMinor > 0) {
      setAmountDollars((found.priceMinor / 100).toFixed(2));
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
      const res = await fetch("/api/admin/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: selectedUserId,
          courseId: selectedCourseId || null,
          amountMinor,
          paymentMethod,
          externalReference: externalReference.trim(),
          notes: paymentNotes.trim(),
          grantAccess: true,
          durationDays: Number(durationDays) || 90,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || "Failed to record payment.");
        setIsSubmitting(false);
        return;
      }

      setIsModalOpen(false);
      setExternalReference("");
      setPaymentNotes("");
      loadData();
    } catch {
      setSubmitError("Connection error while recording payment.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalCollectedMinor = payments.reduce((acc, p) => acc + (p.amountMinor || 0), 0);

  return (
    <div className="space-y-8 animate-fade-in max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-800">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-amber-400 uppercase tracking-wider mb-1">
            <Shield className="w-3.5 h-3.5" />
            <span>Platform Billing &amp; Enrollment</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
            Payments &amp; Paid Grants
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Record verified student payments. Recording a payment automatically grants the student paid access without consuming their free allowance.
          </p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-2 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>+ Record Payment</span>
        </button>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl">
          <span className="text-[11px] font-medium text-zinc-400 uppercase tracking-wider">
            Total Payments Recorded
          </span>
          <div className="text-2xl font-extrabold text-zinc-100 mt-1">
            {payments.length}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl">
          <span className="text-[11px] font-medium text-emerald-400 uppercase tracking-wider">
            Total Value Verified
          </span>
          <div className="text-2xl font-extrabold text-emerald-400 mt-1 font-mono">
            ${(totalCollectedMinor / 100).toFixed(2)}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl">
          <span className="text-[11px] font-medium text-indigo-400 uppercase tracking-wider">
            Access Type
          </span>
          <div className="text-sm font-semibold text-zinc-200 mt-1">
            Auto-Enrolled (Free Slot Intact)
          </div>
        </div>
      </div>

      {/* Payments History Table */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-900/90 border-b border-zinc-800 text-zinc-400 uppercase font-mono text-[10px] tracking-wider">
              <tr>
                <th className="py-3.5 px-4 font-semibold">Student</th>
                <th className="py-3.5 px-4 font-semibold">Course</th>
                <th className="py-3.5 px-4 font-semibold">Amount</th>
                <th className="py-3.5 px-4 font-semibold">Method</th>
                <th className="py-3.5 px-4 font-semibold">Reference</th>
                <th className="py-3.5 px-4 font-semibold">Date</th>
                <th className="py-3.5 px-4 font-semibold text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-zinc-500">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-zinc-400" />
                    <span>Loading payment records...</span>
                  </td>
                </tr>
              ) : payments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-zinc-500">
                    No payment records found. Click &quot;Record Payment&quot; above to log a verified payment.
                  </td>
                </tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id} className="hover:bg-zinc-900/50 transition-colors">
                    <td className="py-3.5 px-4">
                      <div>
                        <span className="font-semibold text-zinc-200 block">
                          {p.user?.name || "Student"}
                        </span>
                        <span className="text-[11px] text-zinc-500 font-mono">
                          {p.user?.email}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-zinc-300">
                      {p.course?.title || "Platform / General"}
                    </td>

                    <td className="py-3.5 px-4 font-mono font-bold text-emerald-400">
                      ${(p.amountMinor / 100).toFixed(2)} {p.currency}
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

                    <td className="py-3.5 px-4 text-right">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{p.status}</span>
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Payment Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Record Verified Payment"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4 text-xs">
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

          <div>
            <label className="block text-zinc-400 font-medium mb-1">
              Select Course
            </label>
            <select
              value={selectedCourseId}
              onChange={(e) => handleCourseChange(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 transition-colors"
            >
              {coursesList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} {c.priceMinor > 0 ? `($${(c.priceMinor / 100).toFixed(2)})` : ""}
                </option>
              ))}
            </select>
          </div>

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
                <option value="OTHER">Other Manual</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-zinc-400 font-medium mb-1">
                Course Access Duration (Days)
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

            <div>
              <label className="block text-zinc-400 font-medium mb-1">
                External Ref / Receipt #
              </label>
              <input
                type="text"
                value={externalReference}
                onChange={(e) => setExternalReference(e.target.value)}
                placeholder="e.g. TXN-948275"
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 placeholder:text-zinc-600 transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-zinc-400 font-medium mb-1">
              Notes
            </label>
            <input
              type="text"
              value={paymentNotes}
              onChange={(e) => setPaymentNotes(e.target.value)}
              placeholder="e.g. Verified by Omar via email confirmation"
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 placeholder:text-zinc-600 transition-colors"
            />
          </div>

          {submitError && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
              {submitError}
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? "Recording..." : "Record & Enroll"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
