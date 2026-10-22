"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  HelpCircle,
  Plus,
  Search,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Eye,
  EyeOff,
  Sparkles,
  Layers,
  ArrowUpDown,
  BookOpen,
  X,
  CreditCard,
  Gift,
  ShieldCheck,
  LifeBuoy,
  Compass,
  FolderOpen,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";

interface FAQItem {
  id: string;
  question: string;
  answer: string;
  category: string;
  status: "PUBLISHED" | "DRAFT" | "ARCHIVED";
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

interface CategoryConfig {
  value: string;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

const CATEGORIES: CategoryConfig[] = [
  {
    value: "GETTING_STARTED",
    label: "Getting Started",
    description: "Account creation, logging in, basic navigation, and initial orientation.",
    icon: Compass,
  },
  {
    value: "FREE_TRIAL",
    label: "Free Tier & Course Trial",
    description: "Trial activations, preview lectures, free course allowances, and trial rules.",
    icon: Sparkles,
  },
  {
    value: "MEMBERSHIPS",
    label: "Memberships & Access",
    description: "Monthly & annual subscription tiers, course allowances, and plan renewals.",
    icon: Layers,
  },
  {
    value: "COURSES",
    label: "Courses & Allowances",
    description: "Direct course purchases, 90-day access durations, certificates, and curriculum updates.",
    icon: BookOpen,
  },
  {
    value: "WALLET_AND_PAYMENTS",
    label: "Wallet & Payments",
    description: "Edclipse Wallet balance, regional pricing (PKR/INR/USD), and payment receipts.",
    icon: CreditCard,
  },
  {
    value: "LOYALTY_AND_REFERRALS",
    label: "Loyalty & Referrals",
    description: "Reward points, student referral links, qualification bonuses, and reward redemptions.",
    icon: Gift,
  },
  {
    value: "ACCOUNT_AND_SECURITY",
    label: "Security & Anti-Piracy",
    description: "Two-factor authentication (TOTP), active device sessions, and video DRM protection.",
    icon: ShieldCheck,
  },
  {
    value: "SUPPORT",
    label: "Discord & Support",
    description: "Private support tickets, official contact email, and student community Discord.",
    icon: LifeBuoy,
  },
];

export default function AdminFAQPage() {
  const { hasCapability } = useAdminPermissions();
  const canCreate = hasCapability("content.faq.create");
  const canEdit = hasCapability("content.faq.edit");
  const canDelete = hasCapability("content.faq.delete");

  const [faqs, setFaqs] = useState<FAQItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [actionNotice, setActionNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Create Modal
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newQuestion, setNewQuestion] = useState("");
  const [newAnswer, setNewAnswer] = useState("");
  const [newCategory, setNewCategory] = useState("GETTING_STARTED");
  const [newStatus, setNewStatus] = useState<"PUBLISHED" | "DRAFT" | "ARCHIVED">("PUBLISHED");
  const [newDisplayOrder, setNewDisplayOrder] = useState(0);

  // Edit Modal
  const [editingFAQ, setEditingFAQ] = useState<FAQItem | null>(null);
  const [editQuestion, setEditQuestion] = useState("");
  const [editAnswer, setEditAnswer] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editStatus, setEditStatus] = useState<"PUBLISHED" | "DRAFT" | "ARCHIVED">("PUBLISHED");
  const [editDisplayOrder, setEditDisplayOrder] = useState(0);
  const [isUpdating, setIsUpdating] = useState(false);

  // Delete Modal
  const [deletingFAQ, setDeletingFAQ] = useState<FAQItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadFAQs = async () => {
    try {
      setIsLoading(true);
      const res = await fetch("/api/admin/faq", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setFaqs(data.faqs || []);
      } else {
        setActionNotice({ type: "error", text: "Failed to load FAQs." });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error loading FAQs." });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadFAQs();
  }, []);

  const handleCreateFAQ = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!newQuestion.trim() || !newAnswer.trim()) {
      setActionNotice({ type: "error", text: "Question and Answer are required." });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/admin/faq", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: newQuestion.trim(),
          answer: newAnswer.trim(),
          category: newCategory,
          status: newStatus,
          displayOrder: Number(newDisplayOrder) || 0,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({ type: "success", text: "FAQ created successfully!" });
        setIsCreateModalOpen(false);
        setNewQuestion("");
        setNewAnswer("");
        setNewDisplayOrder(0);
        await loadFAQs();
      } else {
        setActionNotice({ type: "error", text: data.error || "Failed to create FAQ." });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error creating FAQ." });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenEdit = (faq: FAQItem) => {
    setEditingFAQ(faq);
    setEditQuestion(faq.question);
    setEditAnswer(faq.answer);
    setEditCategory(faq.category);
    setEditStatus(faq.status);
    setEditDisplayOrder(faq.displayOrder);
  };

  const handleUpdateFAQ = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFAQ || isUpdating) return;

    if (!editQuestion.trim() || !editAnswer.trim()) {
      setActionNotice({ type: "error", text: "Question and Answer are required." });
      return;
    }

    setIsUpdating(true);
    try {
      const res = await fetch(`/api/admin/faq/${editingFAQ.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: editQuestion.trim(),
          answer: editAnswer.trim(),
          category: editCategory,
          status: editStatus,
          displayOrder: Number(editDisplayOrder) || 0,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({ type: "success", text: "FAQ updated successfully!" });
        setEditingFAQ(null);
        await loadFAQs();
      } else {
        setActionNotice({ type: "error", text: data.error || "Failed to update FAQ." });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error updating FAQ." });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleToggleStatus = async (faq: FAQItem) => {
    const newSt = faq.status === "PUBLISHED" ? "DRAFT" : "PUBLISHED";
    try {
      const res = await fetch(`/api/admin/faq/${faq.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newSt }),
      });
      if (res.ok) {
        setActionNotice({
          type: "success",
          text: `FAQ status changed to ${newSt.toLowerCase()}.`,
        });
        await loadFAQs();
      }
    } catch {
      setActionNotice({ type: "error", text: "Failed to toggle status." });
    }
  };

  const handleDeleteFAQ = async () => {
    if (!deletingFAQ || isDeleting) return;

    setIsDeleting(true);
    try {
      const res = await fetch(`/api/admin/faq/${deletingFAQ.id}`, {
        method: "DELETE",
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({ type: "success", text: "FAQ deleted successfully." });
        setDeletingFAQ(null);
        await loadFAQs();
      } else {
        setActionNotice({ type: "error", text: data.error || "Failed to delete FAQ." });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error deleting FAQ." });
    } finally {
      setIsDeleting(false);
    }
  };

  // Filtered FAQs
  const filteredFAQs = useMemo(() => {
    return faqs.filter((faq) => {
      if (categoryFilter !== "ALL" && faq.category !== categoryFilter) return false;
      if (statusFilter !== "ALL" && faq.status !== statusFilter) return false;
      if (!searchQuery.trim()) return true;

      const q = searchQuery.toLowerCase();
      return (
        faq.question.toLowerCase().includes(q) ||
        faq.answer.toLowerCase().includes(q)
      );
    });
  }, [faqs, categoryFilter, statusFilter, searchQuery]);

  const publishedCount = useMemo(() => faqs.filter((f) => f.status === "PUBLISHED").length, [faqs]);
  const draftCount = useMemo(() => faqs.filter((f) => f.status === "DRAFT").length, [faqs]);

  // Category stats map
  const categoryStats = useMemo(() => {
    const map: Record<string, { total: number; published: number; draft: number }> = {};
    for (const c of CATEGORIES) {
      map[c.value] = { total: 0, published: 0, draft: 0 };
    }
    for (const f of faqs) {
      if (map[f.category]) {
        map[f.category].total++;
        if (f.status === "PUBLISHED") map[f.category].published++;
        if (f.status === "DRAFT") map[f.category].draft++;
      }
    }
    return map;
  }, [faqs]);

  return (
    <div className="space-y-8 animate-fade-in max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b dark:border-[#272732] border-stone-200">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-amber-600 dark:text-amber-400 uppercase tracking-wider mb-1">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Support &amp; Student Guidance</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            FAQ &amp; Help Center Manager
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            Manage student-facing knowledge base entries, categorized question answers, and help guides.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            onClick={loadFAQs}
            title="Refresh FAQs"
            className="p-2.5 bg-white dark:bg-[#12121a] bg-stone-50 hover:bg-zinc-100 dark:hover:dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 rounded-xl text-zinc-600 dark:text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-800 dark:text-stone-200 transition-colors cursor-pointer shadow-xs"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin text-amber-500" : ""}`} />
          </button>

          {canCreate && (
            <button
              onClick={() => {
                setIsCreateModalOpen(true);
                setNewDisplayOrder(faqs.length + 1);
              }}
              className="px-4 py-2.5 bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ Create FAQ</span>
            </button>
          )}
        </div>
      </div>

      {/* Action Notice */}
      {actionNotice && (
        <div
          className={`p-4 rounded-2xl text-xs flex items-center justify-between gap-3 animate-fade-in ${
            actionNotice.type === "success"
              ? "bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300"
              : "bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-300"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {actionNotice.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            )}
            <span>{actionNotice.text}</span>
          </div>
          <button
            onClick={() => setActionNotice(null)}
            className="text-stone-500 dark:text-stone-400 hover:text-zinc-600 dark:hover:text-stone-800 dark:text-stone-200 text-sm font-bold px-1"
          >
            ×
          </button>
        </div>
      )}

      {/* Metrics Overview Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xs">
          <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400 uppercase tracking-wider block">
            Total FAQs
          </span>
          <div className="text-2xl font-bold text-stone-900 dark:text-stone-100 mt-1 font-mono">
            {faqs.length}
          </div>
        </div>

        <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xs">
          <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 uppercase tracking-wider block">
            Published Live
          </span>
          <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 font-mono">
            {publishedCount}
          </div>
        </div>

        <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xs">
          <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 uppercase tracking-wider block">
            Drafts &amp; Hidden
          </span>
          <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1 font-mono">
            {draftCount}
          </div>
        </div>

        <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xs">
          <span className="text-[11px] font-medium text-violet-600 dark:text-violet-400 uppercase tracking-wider block">
            Categories
          </span>
          <div className="text-2xl font-bold text-violet-600 dark:text-violet-400 mt-1 font-mono">
            {CATEGORIES.length}
          </div>
        </div>
      </div>

      {/* Category Summary Cards Grid */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-700 dark:text-stone-700 dark:text-stone-300">
            Browse By Category
          </span>
          {categoryFilter !== "ALL" && (
            <button
              onClick={() => setCategoryFilter("ALL")}
              className="text-xs text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
            >
              Reset to All Categories
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {CATEGORIES.map((c) => {
            const Icon = c.icon;
            const stat = categoryStats[c.value] || { total: 0, published: 0, draft: 0 };
            const isSelected = categoryFilter === c.value;

            return (
              <button
                key={c.value}
                onClick={() => setCategoryFilter(isSelected ? "ALL" : c.value)}
                className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? "bg-amber-50 border-amber-400 ring-2 ring-amber-400/50 dark:bg-amber-950/20 dark:border-amber-500/60 shadow-md"
                    : "bg-white hover:bg-zinc-50 border-stone-200 dark:bg-[#12121a] bg-white dark:hover:dark:bg-[#12121a] bg-white dark:border-[#272732] border-stone-200"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className={`p-1.5 rounded-lg ${
                      isSelected ? "bg-amber-500/20 text-amber-600 dark:text-amber-400" : "bg-zinc-100 dark:dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400"
                    }`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-sm font-bold font-mono text-stone-900 dark:text-stone-100">
                      {stat.total}
                    </span>
                  </div>

                  <p className="text-xs font-bold text-stone-900 dark:text-white truncate">
                    {c.label}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 mt-2.5 text-[10px] font-medium">
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {stat.published} pub
                  </span>
                  <span className="text-stone-700 dark:text-stone-300 dark:text-zinc-700">•</span>
                  <span className="text-amber-600 dark:text-amber-400">
                    {stat.draft} draft
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 p-3 rounded-2xl shadow-xs">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-stone-500 dark:text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search FAQs by question or answer..."
            className="w-full bg-zinc-50 dark:dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl pl-9 pr-3 py-1.5 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-500 dark:text-stone-400 focus:border-amber-500 transition-colors"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {/* Category Filter Dropdown */}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-zinc-50 dark:dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-1.5 text-xs text-zinc-800 dark:text-stone-800 dark:text-stone-200 focus:border-amber-500 transition-colors"
          >
            <option value="ALL">All Categories ({faqs.length})</option>
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label} ({categoryStats[c.value]?.total || 0})
              </option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-zinc-50 dark:dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-1.5 text-xs text-zinc-800 dark:text-stone-800 dark:text-stone-200 focus:border-amber-500 transition-colors"
          >
            <option value="ALL">All Statuses</option>
            <option value="PUBLISHED">Published Only</option>
            <option value="DRAFT">Draft Only</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>
      </div>

      {/* Categorized FAQ Display */}
      {isLoading ? (
        <div className="py-16 text-center text-xs text-stone-400 dark:text-stone-500 flex flex-col items-center justify-center gap-2">
          <RefreshCw className="w-5 h-5 animate-spin text-amber-500" />
          <span>Loading knowledge base entries...</span>
        </div>
      ) : filteredFAQs.length === 0 ? (
        <div className="py-16 text-center text-xs text-stone-400 dark:text-stone-500 dark:bg-[#12121a] bg-white rounded-2xl border dark:border-[#272732] border-stone-200">
          No FAQs match your search or filter criteria.
        </div>
      ) : (
        <div className="space-y-8">
          {CATEGORIES.filter(
            (c) => categoryFilter === "ALL" || categoryFilter === c.value
          ).map((cat) => {
            const sectionFAQs = filteredFAQs.filter((f) => f.category === cat.value);
            if (sectionFAQs.length === 0) return null;

            const Icon = cat.icon;
            const publishedInSection = sectionFAQs.filter((f) => f.status === "PUBLISHED").length;
            const draftInSection = sectionFAQs.filter((f) => f.status === "DRAFT").length;

            return (
              <section
                key={cat.value}
                className="rounded-3xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 p-5 sm:p-6 shadow-xs space-y-4"
              >
                {/* Category Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-100 dark:border-[#272732] border-stone-200 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-600/30 text-amber-600 dark:text-amber-400">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-stone-900 dark:text-white tracking-tight">
                        {cat.label}
                      </h2>
                      <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                        {cat.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-auto text-xs font-semibold">
                    <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30 text-[10px]">
                      {publishedInSection} Published
                    </span>
                    {draftInSection > 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/30 text-[10px]">
                        {draftInSection} Draft
                      </span>
                    )}
                  </div>
                </div>

                {/* FAQ Cards List */}
                <div className="divide-y divide-zinc-100 dark:dark:divide-[#272732] divide-stone-200">
                  {sectionFAQs.map((faq) => (
                    <div
                      key={faq.id}
                      className="py-3.5 first:pt-1 last:pb-1 flex flex-col md:flex-row md:items-start justify-between gap-4 hover:bg-zinc-50/60 dark:hover:dark:bg-[#181824] bg-stone-100/30 -mx-2 px-2 rounded-xl transition-colors"
                    >
                      <div className="space-y-1.5 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] text-stone-500 dark:text-stone-400 bg-zinc-100 dark:dark:bg-[#181824] bg-stone-100 px-1.5 py-0.5 rounded">
                            #{faq.displayOrder}
                          </span>
                          <h3 className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100">
                            {faq.question}
                          </h3>
                        </div>
                        <p className="text-xs text-zinc-600 dark:text-stone-500 dark:text-stone-400 leading-relaxed max-w-3xl whitespace-pre-line">
                          {faq.answer}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                        {/* Status Toggle Button */}
                        {canEdit ? (
                          <button
                            onClick={() => handleToggleStatus(faq)}
                            title="Click to toggle status"
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold transition-colors cursor-pointer ${
                              faq.status === "PUBLISHED"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30 hover:opacity-80"
                                : faq.status === "DRAFT"
                                ? "bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/30 hover:opacity-80"
                                : "bg-zinc-100 text-stone-400 dark:text-stone-500 border border-stone-200 dark:dark:bg-[#181824] bg-stone-100 dark:text-stone-500 dark:text-stone-400 dark:border-[#272732] border-stone-300"
                            }`}
                          >
                            {faq.status === "PUBLISHED" ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" />
                                <span>PUBLISHED</span>
                              </>
                            ) : faq.status === "DRAFT" ? (
                              <>
                                <EyeOff className="w-3 h-3" />
                                <span>DRAFT</span>
                              </>
                            ) : (
                              <span>ARCHIVED</span>
                            )}
                          </button>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold ${
                              faq.status === "PUBLISHED"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30"
                                : faq.status === "DRAFT"
                                ? "bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/30"
                                : "bg-zinc-100 text-stone-400 dark:text-stone-500 border border-stone-200 dark:dark:bg-[#181824] bg-stone-100 dark:text-stone-500 dark:text-stone-400 dark:border-[#272732] border-stone-300"
                            }`}
                          >
                            {faq.status === "PUBLISHED" ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" />
                                <span>PUBLISHED</span>
                              </>
                            ) : faq.status === "DRAFT" ? (
                              <>
                                <EyeOff className="w-3 h-3" />
                                <span>DRAFT</span>
                              </>
                            ) : (
                              <span>ARCHIVED</span>
                            )}
                          </span>
                        )}

                        {/* Edit Button */}
                        {canEdit && (
                          <button
                            onClick={() => handleOpenEdit(faq)}
                            className="p-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-600 dark:dark:bg-[#181824] bg-stone-100 dark:hover:bg-zinc-700 dark:text-stone-700 dark:text-stone-300 transition-colors cursor-pointer"
                            title="Edit FAQ"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {/* Delete Button */}
                        {canDelete && (
                          <button
                            onClick={() => setDeletingFAQ(faq)}
                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 dark:text-rose-400 transition-colors cursor-pointer"
                            title="Delete FAQ"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Create FAQ Modal */}
      {isCreateModalOpen && (
        <Modal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          title="Create New FAQ Entry"
          maxWidth="max-w-xl"
        >
          <form onSubmit={handleCreateFAQ} className="p-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-stone-700 dark:text-stone-300 mb-1">
                Question <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={newQuestion}
                onChange={(e) => setNewQuestion(e.target.value)}
                placeholder="e.g. How does the 24-hour trial work?"
                required
                className="w-full bg-zinc-50 dark:dark:bg-[#181824] bg-stone-50 border border-zinc-300 dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-500 dark:text-stone-400 focus:border-amber-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-stone-700 dark:text-stone-300 mb-1">
                Answer <span className="text-rose-500">*</span>
              </label>
              <textarea
                value={newAnswer}
                onChange={(e) => setNewAnswer(e.target.value)}
                placeholder="Provide a clear, detailed answer..."
                rows={5}
                required
                className="w-full bg-zinc-50 dark:dark:bg-[#181824] bg-stone-50 border border-zinc-300 dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-500 dark:text-stone-400 focus:border-amber-500 transition-colors resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-stone-700 dark:text-stone-300 mb-1">Category</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-full bg-zinc-50 dark:dark:bg-[#181824] bg-stone-50 border border-zinc-300 dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-800 dark:text-stone-200 focus:border-amber-500 transition-colors"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-stone-700 dark:text-stone-300 mb-1">Status</label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as any)}
                  className="w-full bg-zinc-50 dark:dark:bg-[#181824] bg-stone-50 border border-zinc-300 dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-800 dark:text-stone-200 focus:border-amber-500 transition-colors"
                >
                  <option value="PUBLISHED">Published</option>
                  <option value="DRAFT">Draft</option>
                  <option value="ARCHIVED">Archived</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-stone-700 dark:text-stone-300 mb-1">Display Order</label>
                <input
                  type="number"
                  value={newDisplayOrder}
                  onChange={(e) => setNewDisplayOrder(Number(e.target.value))}
                  min={0}
                  className="w-full bg-zinc-50 dark:dark:bg-[#181824] bg-stone-50 border border-zinc-300 dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:border-amber-500 transition-colors font-mono"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 dark:dark:bg-[#181824] bg-stone-100 dark:hover:bg-zinc-700 dark:text-stone-700 dark:text-stone-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !canCreate}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <span className="w-3.5 h-3.5 border-2 border-zinc-950/30 border-t-zinc-950 rounded-full animate-spin" />
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create FAQ</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit FAQ Modal */}
      {editingFAQ && (
        <Modal
          isOpen={Boolean(editingFAQ)}
          onClose={() => setEditingFAQ(null)}
          title="Edit FAQ"
          maxWidth="max-w-xl"
        >
          <form onSubmit={handleUpdateFAQ} className="p-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-stone-700 dark:text-stone-300 mb-1">
                Question <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={editQuestion}
                onChange={(e) => setEditQuestion(e.target.value)}
                required
                className="w-full bg-zinc-50 dark:dark:bg-[#181824] bg-stone-50 border border-zinc-300 dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-500 dark:text-stone-400 focus:border-amber-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-stone-700 dark:text-stone-300 mb-1">
                Answer <span className="text-rose-500">*</span>
              </label>
              <textarea
                value={editAnswer}
                onChange={(e) => setEditAnswer(e.target.value)}
                rows={5}
                required
                className="w-full bg-zinc-50 dark:dark:bg-[#181824] bg-stone-50 border border-zinc-300 dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-500 dark:text-stone-400 focus:border-amber-500 transition-colors resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-stone-700 dark:text-stone-300 mb-1">Category</label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="w-full bg-zinc-50 dark:dark:bg-[#181824] bg-stone-50 border border-zinc-300 dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-800 dark:text-stone-200 focus:border-amber-500 transition-colors"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-stone-700 dark:text-stone-300 mb-1">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as any)}
                  className="w-full bg-zinc-50 dark:dark:bg-[#181824] bg-stone-50 border border-zinc-300 dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-800 dark:text-stone-200 focus:border-amber-500 transition-colors"
                >
                  <option value="PUBLISHED">Published</option>
                  <option value="DRAFT">Draft</option>
                  <option value="ARCHIVED">Archived</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-stone-700 dark:text-stone-300 mb-1">Display Order</label>
                <input
                  type="number"
                  value={editDisplayOrder}
                  onChange={(e) => setEditDisplayOrder(Number(e.target.value))}
                  min={0}
                  className="w-full bg-zinc-50 dark:dark:bg-[#181824] bg-stone-50 border border-zinc-300 dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:border-amber-500 transition-colors font-mono"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setEditingFAQ(null)}
                className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 dark:dark:bg-[#181824] bg-stone-100 dark:hover:bg-zinc-700 dark:text-stone-700 dark:text-stone-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isUpdating || !canEdit}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isUpdating ? (
                  <span className="w-3.5 h-3.5 border-2 border-zinc-950/30 border-t-zinc-950 rounded-full animate-spin" />
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Save Changes</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Delete Confirmation Modal */}
      {deletingFAQ && (
        <Modal
          isOpen={Boolean(deletingFAQ)}
          onClose={() => setDeletingFAQ(null)}
          title="Delete FAQ"
          maxWidth="max-w-md"
        >
          <div className="p-6 space-y-4">
            <p className="text-xs text-zinc-600 dark:text-stone-700 dark:text-stone-300 leading-relaxed">
              Are you sure you want to permanently delete this FAQ?
            </p>
            <div className="p-3 rounded-xl bg-zinc-50 dark:dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 text-xs font-medium text-zinc-800 dark:text-stone-800 dark:text-stone-200">
              &quot;{deletingFAQ.question}&quot;
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t dark:border-[#272732] border-stone-200">
              <button
                onClick={() => setDeletingFAQ(null)}
                className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 dark:dark:bg-[#181824] bg-stone-100 dark:hover:bg-zinc-700 dark:text-stone-700 dark:text-stone-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteFAQ}
                disabled={isDeleting || !canDelete}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-rose-600/20 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isDeleting ? (
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Permanently</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
