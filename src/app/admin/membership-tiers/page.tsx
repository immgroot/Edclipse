"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Layers,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Clock,
  DollarSign,
  Award,
  Sparkles,
  ArrowUpDown,
  RefreshCw,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";

interface MembershipTier {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  priceMinor: number;
  currency: string;
  pricePKRMinor?: number | null;
  priceINRMinor?: number | null;
  durationDays: number;
  courseAllowance: number;
  isUnlimited: boolean;
  benefits: string[];
  displayOrder: number;
  isActive: boolean;
  isFeatured: boolean;
  badgeText: string | null;
  createdAt: string;
}

export default function AdminMembershipTiersPage() {
  const [tiers, setTiers] = useState<MembershipTier[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTier, setEditingTier] = useState<MembershipTier | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [priceDollars, setPriceDollars] = useState("5.99");
  const [pricePKR, setPricePKR] = useState("");
  const [priceINR, setPriceINR] = useState("");
  const [durationDays, setDurationDays] = useState(30);
  const [courseAllowance, setCourseAllowance] = useState(3);
  const [isUnlimited, setIsUnlimited] = useState(false);
  const [accessMode, setAccessMode] = useState("SELECTED_COURSE_RULES");
  const [benefitsText, setBenefitsText] = useState("");
  const [displayOrder, setDisplayOrder] = useState(1);
  const [isActive, setIsActive] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [badgeText, setBadgeText] = useState("");

  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const loadTiers = async () => {
    try {
      setIsLoading(true);
      const res = await fetch("/api/membership/tiers", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setTiers(data.tiers || []);
      }
    } catch (err) {
      console.error("Failed to load tiers:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadTiers();
  }, []);

  const handleOpenCreate = () => {
    setEditingTier(null);
    setName("");
    setSlug("");
    setDescription("");
    setPriceDollars("9.99");
    setPricePKR("");
    setPriceINR("");
    setDurationDays(30);
    setCourseAllowance(3);
    setIsUnlimited(false);
    setAccessMode("SELECTED_COURSE_RULES");
    setBenefitsText("Full HD video streaming\nDownloadable project assets\nCourse notes & bookmarks");
    setDisplayOrder(tiers.length + 1);
    setIsActive(true);
    setIsFeatured(false);
    setBadgeText("");
    setErrorMessage("");
    setIsModalOpen(true);
  };

  const handleOpenEdit = (tier: MembershipTier) => {
    setEditingTier(tier);
    setName(tier.name);
    setSlug(tier.slug);
    setDescription(tier.description || "");
    setPriceDollars((tier.priceMinor / 100).toFixed(2));
    setPricePKR(tier.pricePKRMinor ? (tier.pricePKRMinor / 100).toFixed(0) : "");
    setPriceINR(tier.priceINRMinor ? (tier.priceINRMinor / 100).toFixed(0) : "");
    setDurationDays(tier.durationDays);
    setCourseAllowance(tier.courseAllowance);
    setIsUnlimited(tier.isUnlimited);
    setAccessMode((tier as any).accessMode || "SELECTED_COURSE_RULES");
    setBenefitsText(tier.benefits.join("\n"));
    setDisplayOrder(tier.displayOrder);
    setIsActive(tier.isActive);
    setIsFeatured(tier.isFeatured);
    setBadgeText(tier.badgeText || "");
    setErrorMessage("");
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    const priceMinor = Math.round(parseFloat(priceDollars || "0") * 100);
    const pricePKRMinor = pricePKR.trim() ? Math.round(parseFloat(pricePKR.trim()) * 100) : null;
    const priceINRMinor = priceINR.trim() ? Math.round(parseFloat(priceINR.trim()) * 100) : null;
    const benefits = benefitsText
      .split("\n")
      .map((b) => b.trim())
      .filter(Boolean);

    const payload = {
      name: name.trim(),
      slug: slug.trim().toLowerCase(),
      description: description.trim() || null,
      priceMinor,
      pricePKRMinor,
      priceINRMinor,
      durationDays: parseInt(String(durationDays), 10) || 30,
      courseAllowance: isUnlimited ? 0 : parseInt(String(courseAllowance), 10) || 0,
      isUnlimited,
      accessMode,
      benefits,
      displayOrder: parseInt(String(displayOrder), 10) || 0,
      isActive,
      isFeatured,
      badgeText: badgeText.trim() || null,
    };

    try {
      const url = editingTier ? `/api/membership/tiers/${editingTier.id}` : "/api/membership/tiers";
      const method = editingTier ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || "Failed to save tier.");
        return;
      }

      setSuccessMessage(data.message || "Tier saved successfully.");
      setIsModalOpen(false);
      await loadTiers();
    } catch {
      setErrorMessage("Network error while saving tier.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (tier: MembershipTier) => {
    if (!confirm(`Are you sure you want to deactivate or remove "${tier.name}"?`)) return;

    try {
      const res = await fetch(`/api/membership/tiers/${tier.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await loadTiers();
      }
    } catch (err) {
      console.error("Delete failed:", err);
    }
  };

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-800">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-violet-400 uppercase tracking-wider mb-1">
            <Layers className="w-3.5 h-3.5" />
            <span>Commerce &amp; Monetization</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Membership Tiers</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Configure dynamic subscription plans, pricing, course allowances, and commercial snapshots.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/admin/access-matrix"
            className="px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-violet-400 border border-violet-500/30 text-xs font-semibold transition-colors flex items-center gap-2"
          >
            <Layers className="w-4 h-4 text-violet-400" />
            <span>Access Matrix</span>
          </Link>

          <button
            type="button"
            onClick={loadTiers}
            className="p-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 text-xs transition-colors cursor-pointer"
            title="Refresh Tiers"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin text-violet-400" : ""}`} />
          </button>

          <button
            onClick={handleOpenCreate}
            className="px-4 py-2.5 bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-violet-950/40 transition-all flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ Add Plan Tier</span>
          </button>
        </div>
      </div>

      {successMessage && (
        <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-emerald-300 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>{successMessage}</span>
          </div>
          <button onClick={() => setSuccessMessage("")} className="underline">Dismiss</button>
        </div>
      )}

      {/* Tiers Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-64 rounded-2xl bg-zinc-900/40 border border-zinc-800 animate-pulse" />
          ))}
        </div>
      ) : tiers.length === 0 ? (
        <div className="p-12 rounded-2xl bg-zinc-900/40 border border-zinc-800 text-center space-y-3">
          <Layers className="w-10 h-10 text-zinc-600 mx-auto" />
          <h3 className="text-base font-semibold text-zinc-300">No membership tiers configured</h3>
          <p className="text-xs text-zinc-500 max-w-md mx-auto">
            Click &quot;+ Add Plan Tier&quot; above to create your first subscription tier.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {tiers.map((tier) => (
            <div
              key={tier.id}
              className={`p-6 rounded-2xl bg-zinc-900/80 border transition-all flex flex-col justify-between space-y-5 ${
                tier.isFeatured
                  ? "border-violet-500/80 shadow-lg shadow-violet-950/30"
                  : "border-zinc-800 hover:border-zinc-700"
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-zinc-500 font-bold">#{tier.displayOrder}</span>
                    <span className="font-bold text-white text-base">{tier.name}</span>
                  </div>
                  {tier.badgeText && (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-violet-600 text-white">
                      {tier.badgeText}
                    </span>
                  )}
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-black font-mono text-white">
                    ${(tier.priceMinor / 100).toFixed(2)}
                  </span>
                  <span className="text-xs text-zinc-400 font-mono">
                    / {tier.durationDays} Days
                  </span>
                </div>

                <p className="text-xs text-zinc-400 leading-relaxed min-h-[32px]">
                  {tier.description || "No description provided."}
                </p>

                <div className="space-y-2 pt-3 border-t border-zinc-800 text-xs">
                  <div className="flex items-center gap-2 text-zinc-200">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>
                      {tier.isUnlimited ? "Unlimited courses" : `${tier.courseAllowance} Course allowance`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-zinc-400">
                    <span className="font-mono text-[11px] text-zinc-500">Slug:</span>
                    <span className="font-mono text-[11px] text-zinc-300">{tier.slug}</span>
                  </div>
                  <div className="flex items-center gap-2 text-zinc-400">
                    <span className="font-mono text-[11px] text-zinc-500">Status:</span>
                    <span className={`text-[11px] font-bold ${tier.isActive ? "text-emerald-400" : "text-zinc-500"}`}>
                      {tier.isActive ? "ACTIVE" : "INACTIVE"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-4 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => handleOpenEdit(tier)}
                  className="flex-1 py-2 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Edit Plan</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(tier)}
                  className="p-2 rounded-lg bg-zinc-800 hover:bg-rose-950/40 text-zinc-400 hover:text-rose-400 border border-zinc-700 transition-colors cursor-pointer"
                  title="Archive / Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal: Create or Edit Plan */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingTier ? `Edit: ${editingTier.name}` : "Create Membership Plan"}
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {errorMessage && (
            <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/40 text-rose-300">
              {errorMessage}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-zinc-300 font-semibold mb-1">Plan Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!editingTier) {
                    setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, "-"));
                  }
                }}
                placeholder="e.g. Pro Access"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-zinc-100 focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-zinc-300 font-semibold mb-1">Slug (URL / Key) *</label>
              <input
                type="text"
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""))}
                placeholder="e.g. pro"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 font-mono text-zinc-100 focus:border-violet-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-zinc-300 font-semibold mb-1">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief summary of who this plan is best suited for..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-zinc-100 focus:border-violet-500"
            />
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-zinc-300 font-semibold mb-1">Price (USD) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={priceDollars}
                onChange={(e) => setPriceDollars(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 font-mono text-zinc-100 focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-zinc-300 font-semibold mb-1">Duration (Days) *</label>
              <input
                type="number"
                min="1"
                required
                value={durationDays}
                onChange={(e) => setDurationDays(parseInt(e.target.value, 10) || 30)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 font-mono text-zinc-100 focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-zinc-300 font-semibold mb-1">Course Allowance</label>
              <input
                type="number"
                min="0"
                disabled={isUnlimited}
                value={isUnlimited ? 0 : courseAllowance}
                onChange={(e) => setCourseAllowance(parseInt(e.target.value, 10) || 0)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 font-mono text-zinc-100 disabled:opacity-40 focus:border-violet-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-zinc-300 font-semibold mb-1">Access Mode *</label>
            <select
              value={accessMode}
              onChange={(e) => setAccessMode(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-zinc-100 focus:border-violet-500 font-mono text-xs cursor-pointer"
            >
              <option value="SELECTED_COURSE_RULES">SELECTED_COURSE_RULES (Individual Course × Tier Rules)</option>
              <option value="ALL_PUBLISHED_COURSES_INCLUDED">ALL_PUBLISHED_COURSES_INCLUDED (All-Access Pass / Ultimate)</option>
              <option value="UNLIMITED_ALLOWANCE">UNLIMITED_ALLOWANCE (Unlimited Credits for Eligible Courses)</option>
            </select>
            <p className="text-[10px] text-zinc-500 mt-1">
              Determines whether this tier requires individual course access rules or grants direct access to all published courses.
            </p>
          </div>

          {/* Regional Price Overrides */}
          <div className="p-3.5 rounded-xl bg-zinc-950/60 border border-zinc-800/80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200 uppercase tracking-wider">
                Regional Price Overrides (Optional)
              </span>
              <span className="text-[10px] text-zinc-500">
                Fallback: USD default price
              </span>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-zinc-400 font-medium mb-1">
                  Pakistan Price (PKR Rs)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs text-zinc-500 font-mono">Rs</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={pricePKR}
                    onChange={(e) => setPricePKR(e.target.value)}
                    placeholder="e.g. 1999"
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 pl-9 font-mono text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500"
                  />
                </div>
                <span className="text-[10px] text-zinc-500 mt-0.5 block">
                  Leave blank to use default USD price.
                </span>
              </div>

              <div>
                <label className="block text-zinc-400 font-medium mb-1">
                  India Price (INR ₹)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs text-zinc-500 font-mono">₹</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={priceINR}
                    onChange={(e) => setPriceINR(e.target.value)}
                    placeholder="e.g. 799"
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 pl-8 font-mono text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500"
                  />
                </div>
                <span className="text-[10px] text-zinc-500 mt-0.5 block">
                  Leave blank to use default USD price.
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-6 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isUnlimited}
                onChange={(e) => setIsUnlimited(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-900 text-violet-600 focus:ring-violet-500"
              />
              <span className="text-zinc-300 font-medium">Unlimited Courses (No Allowance Limit)</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-900 text-violet-600 focus:ring-violet-500"
              />
              <span className="text-zinc-300 font-medium">Featured (Highlight Card)</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-900 text-violet-600 focus:ring-violet-500"
              />
              <span className="text-zinc-300 font-medium">Active (Visible to Students)</span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-zinc-300 font-semibold mb-1">Badge Text (Optional)</label>
              <input
                type="text"
                value={badgeText}
                onChange={(e) => setBadgeText(e.target.value)}
                placeholder="e.g. MOST POPULAR, BEST VALUE"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-zinc-100 focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-zinc-300 font-semibold mb-1">Display Order</label>
              <input
                type="number"
                value={displayOrder}
                onChange={(e) => setDisplayOrder(parseInt(e.target.value, 10) || 0)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 font-mono text-zinc-100 focus:border-violet-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-zinc-300 font-semibold mb-1">
              Benefits List (One per line)
            </label>
            <textarea
              rows={4}
              value={benefitsText}
              onChange={(e) => setBenefitsText(e.target.value)}
              placeholder="Full HD video streaming&#10;Downloadable resources&#10;Multi-device sessions"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 font-mono text-zinc-100 focus:border-violet-500 leading-relaxed"
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 bg-violet-600 hover:bg-violet-500 text-white rounded-lg font-bold shadow-md shadow-violet-950/40"
            >
              {isSaving ? "Saving..." : editingTier ? "Update Plan" : "Create Plan"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
