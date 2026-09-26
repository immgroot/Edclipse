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
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";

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

const CATEGORIES = [
  { value: "GETTING_STARTED", label: "Getting Started" },
  { value: "FREE_TRIAL", label: "Free Tier & 24h Trial" },
  { value: "MEMBERSHIPS", label: "Memberships & Access" },
  { value: "COURSES", label: "Courses & Allowances" },
  { value: "WALLET_AND_PAYMENTS", label: "Wallet & Payments" },
  { value: "LOYALTY_AND_REFERRALS", label: "Loyalty & Referrals" },
  { value: "ACCOUNT_AND_SECURITY", label: "Security & Anti-Piracy" },
  { value: "SUPPORT", label: "Discord & Support" },
];

export default function AdminFAQPage() {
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

  const openEditModal = (faq: FAQItem) => {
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

  const publishedCount = faqs.filter((f) => f.status === "PUBLISHED").length;
  const draftCount = faqs.filter((f) => f.status === "DRAFT").length;

  return (
    <div className="space-y-8 animate-fade-in max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-800">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-amber-400 uppercase tracking-wider mb-1">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Support &amp; Student Guidance</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
            FAQ &amp; Help Center Manager
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Manage student-facing knowledge base entries, common question answers, and categorical guides.
          </p>
        </div>

        <button
          onClick={() => {
            setIsCreateModalOpen(true);
            setNewDisplayOrder(faqs.length + 1);
          }}
          className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-2 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>+ Create FAQ</span>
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
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl">
          <span className="text-[11px] font-medium text-zinc-400 uppercase tracking-wider">
            Total FAQs
          </span>
          <div className="text-2xl font-extrabold text-zinc-100 mt-1 font-mono">
            {faqs.length}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl">
          <span className="text-[11px] font-medium text-emerald-400 uppercase tracking-wider">
            Published Live
          </span>
          <div className="text-2xl font-extrabold text-emerald-400 mt-1 font-mono">
            {publishedCount}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl">
          <span className="text-[11px] font-medium text-amber-400 uppercase tracking-wider">
            Drafts &amp; Hidden
          </span>
          <div className="text-2xl font-extrabold text-amber-400 mt-1 font-mono">
            {draftCount}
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
            placeholder="Search FAQs by question or answer..."
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 transition-colors"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {/* Category Filter */}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-1.5 text-xs text-zinc-200 focus:border-amber-500 transition-colors"
          >
            <option value="ALL">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-1.5 text-xs text-zinc-200 focus:border-amber-500 transition-colors"
          >
            <option value="ALL">All Statuses</option>
            <option value="PUBLISHED">Published</option>
            <option value="DRAFT">Draft</option>
            <option value="ARCHIVED">Archived</option>
          </select>

          <button
            onClick={loadFAQs}
            title="Refresh FAQs"
            className="p-2 bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 rounded-xl text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FAQs Table */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-900/90 border-b border-zinc-800 text-zinc-400 uppercase font-mono text-[10px] tracking-wider">
              <tr>
                <th className="py-3.5 px-4 font-semibold w-12 text-center">#</th>
                <th className="py-3.5 px-4 font-semibold">Question &amp; Answer</th>
                <th className="py-3.5 px-4 font-semibold">Category</th>
                <th className="py-3.5 px-4 font-semibold">Status</th>
                <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-zinc-500">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-zinc-400" />
                    <span>Loading FAQs...</span>
                  </td>
                </tr>
              ) : filteredFAQs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-zinc-500">
                    No FAQs match your search or filter.
                  </td>
                </tr>
              ) : (
                filteredFAQs.map((faq) => {
                  const catLabel = CATEGORIES.find((c) => c.value === faq.category)?.label || faq.category;

                  return (
                    <tr key={faq.id} className="hover:bg-zinc-900/50 transition-colors">
                      <td className="py-3.5 px-4 text-center font-mono text-zinc-500">
                        {faq.displayOrder}
                      </td>

                      <td className="py-3.5 px-4 max-w-md">
                        <div className="font-semibold text-zinc-100 line-clamp-1">
                          {faq.question}
                        </div>
                        <div className="text-[11px] text-zinc-400 line-clamp-2 mt-0.5 leading-relaxed">
                          {faq.answer}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-zinc-800 text-zinc-300 border border-zinc-700">
                          {catLabel}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {faq.status === "PUBLISHED" ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>PUBLISHED</span>
                          </span>
                        ) : faq.status === "DRAFT" ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30">
                            <EyeOff className="w-3 h-3" />
                            <span>DRAFT</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-800 text-zinc-400 border border-zinc-700">
                            <span>ARCHIVED</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleToggleStatus(faq)}
                            title={faq.status === "PUBLISHED" ? "Unpublish (Set to Draft)" : "Publish Live"}
                            className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors cursor-pointer"
                          >
                            {faq.status === "PUBLISHED" ? (
                              <EyeOff className="w-3.5 h-3.5 text-amber-400" />
                            ) : (
                              <Eye className="w-3.5 h-3.5 text-emerald-400" />
                            )}
                          </button>

                          <button
                            onClick={() => openEditModal(faq)}
                            title="Edit FAQ"
                            className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => setDeletingFAQ(faq)}
                            title="Delete FAQ"
                            className="p-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 hover:text-rose-200 border border-rose-800/40 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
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

      {/* Create FAQ Modal */}
      {isCreateModalOpen && (
        <Modal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          title="Create New FAQ"
          maxWidth="max-w-xl"
        >
          <form onSubmit={handleCreateFAQ} className="p-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Question <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                value={newQuestion}
                onChange={(e) => setNewQuestion(e.target.value)}
                placeholder="e.g. How does the 24-hour trial work?"
                required
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Answer <span className="text-rose-400">*</span>
              </label>
              <textarea
                value={newAnswer}
                onChange={(e) => setNewAnswer(e.target.value)}
                placeholder="Provide a clear, detailed answer..."
                rows={5}
                required
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 transition-colors resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Category</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:border-amber-500 transition-colors"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Status</label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as any)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:border-amber-500 transition-colors"
                >
                  <option value="PUBLISHED">Published</option>
                  <option value="DRAFT">Draft</option>
                  <option value="ARCHIVED">Archived</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Display Order</label>
                <input
                  type="number"
                  value={newDisplayOrder}
                  onChange={(e) => setNewDisplayOrder(Number(e.target.value))}
                  min={0}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:border-amber-500 transition-colors font-mono"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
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
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Question <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                value={editQuestion}
                onChange={(e) => setEditQuestion(e.target.value)}
                required
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Answer <span className="text-rose-400">*</span>
              </label>
              <textarea
                value={editAnswer}
                onChange={(e) => setEditAnswer(e.target.value)}
                rows={5}
                required
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 transition-colors resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Category</label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:border-amber-500 transition-colors"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as any)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:border-amber-500 transition-colors"
                >
                  <option value="PUBLISHED">Published</option>
                  <option value="DRAFT">Draft</option>
                  <option value="ARCHIVED">Archived</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Display Order</label>
                <input
                  type="number"
                  value={editDisplayOrder}
                  onChange={(e) => setEditDisplayOrder(Number(e.target.value))}
                  min={0}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:border-amber-500 transition-colors font-mono"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setEditingFAQ(null)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isUpdating}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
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
            <p className="text-xs text-zinc-300 leading-relaxed">
              Are you sure you want to permanently delete this FAQ?
            </p>
            <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-medium text-zinc-200">
              &quot;{deletingFAQ.question}&quot;
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
              <button
                onClick={() => setDeletingFAQ(null)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteFAQ}
                disabled={isDeleting}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-rose-600/20 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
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
