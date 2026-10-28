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
  Eye,
  Check,
  ShieldCheck,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";

interface MembershipTier {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  priceMinor: number;
  basePriceMinor?: number;
  priceUSDMinor?: number | null;
  currency: string;
  pricePKRMinor?: number | null;
  priceINRMinor?: number | null;
  durationDays: number;
  courseAllowance: number;
  renewalAllowance?: number;
  isUnlimited: boolean;
  benefits: string[];
  displayOrder: number;
  isActive: boolean;
  isFeatured: boolean;
  badgeText: string | null;
  createdAt: string;
}

export default function AdminMembershipTiersPage() {
  const { hasCapability } = useAdminPermissions();
  const canCreate = hasCapability("commerce.tiers.create");
  const canEditMetadata = hasCapability("commerce.tiers.edit_metadata");
  const canEditPricing = hasCapability("commerce.tiers.edit_pricing");
  const canDeprecate = hasCapability("commerce.tiers.deprecate");
  const canEditComparisonMatrix = hasCapability("commerce.tiers.comparison_matrix.edit");
  const canEdit = canEditMetadata || canEditPricing;
  const canManage = canCreate || canEdit || canDeprecate;
  const canView =
    hasCapability("commerce.tiers.view") ||
    hasCapability("commerce.tiers.enter") ||
    canManage;
  const canViewAccessMatrix =
    hasCapability("commerce.matrix.view") ||
    hasCapability("commerce.matrix.enter");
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
  const [renewalAllowance, setRenewalAllowance] = useState(1);
  const [isUnlimited, setIsUnlimited] = useState(false);
  const [accessMode, setAccessMode] = useState("SELECTED_COURSE_RULES");
  const [benefitsText, setBenefitsText] = useState("");
  const [displayOrder, setDisplayOrder] = useState(1);
  const [isActive, setIsActive] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [badgeText, setBadgeText] = useState("");
  const [previewRegion, setPreviewRegion] = useState<"USD" | "PKR" | "INR">("USD");

  const STANDARD_BENEFITS = [
    "Full HD Video Streaming",
    "Community & Discord Access",
    "Downloadable Notes & Project Assets",
    "Priority Technical Support",
    "Certificate of Completion",
  ];

  const toggleStandardBenefit = (bText: string) => {
    const current = benefitsText
      .split("\n")
      .map((b) => b.trim())
      .filter(Boolean);
    if (current.includes(bText)) {
      setBenefitsText(current.filter((b) => b !== bText).join("\n"));
    } else {
      setBenefitsText([...current, bText].join("\n"));
    }
  };

  const getConfigurationHealth = () => {
    const issues: { type: "WARNING" | "BLOCKER"; message: string }[] = [];
    const parsedPrice = parseFloat(priceDollars || "0");

    if (accessMode === "ALL_PUBLISHED_COURSES_INCLUDED" && courseAllowance > 0) {
      issues.push({
        type: "WARNING",
        message: `Course allowance (${courseAllowance} slots) is redundant because all published courses are unlocked directly by tier policy.`,
      });
    }

    if (parsedPrice > 0) {
      if (pricePKR.trim() === "0") {
        issues.push({
          type: "WARNING",
          message: "Pakistan price is explicitly 0 while USD is paid. This makes this tier free in Pakistan.",
        });
      }
      if (priceINR.trim() === "0") {
        issues.push({
          type: "WARNING",
          message: "India price is explicitly 0 while USD is paid. This makes this tier free in India.",
        });
      }
    }

    return issues;
  };

  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [customComparisonRows, setCustomComparisonRows] = useState<any[]>([]);
  const [isSavingComparison, setIsSavingComparison] = useState(false);
  const [comparisonNotice, setComparisonNotice] = useState<string | null>(null);

  const loadTiers = async () => {
    try {
      setIsLoading(true);
      const [tiersRes, compRes] = await Promise.all([
        fetch("/api/membership/tiers", { cache: "no-store" }),
        fetch("/api/admin/membership-comparison", { cache: "no-store" }).catch(() => null),
      ]);
      if (tiersRes.ok) {
        const data = await tiersRes.json();
        setTiers(data.tiers || []);
      }
      if (compRes && compRes.ok) {
        const compData = await compRes.json();
        setCustomComparisonRows(compData.customRows || []);
      }
    } catch (err) {
      console.error("Failed to load tiers or comparison data:", err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveComparison = async () => {
    setIsSavingComparison(true);
    setComparisonNotice(null);
    try {
      const res = await fetch("/api/admin/membership-comparison", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: customComparisonRows }),
      });
      const data = await res.json();
      if (!res.ok) {
        setComparisonNotice(`Error: ${data.error || "Failed to save comparison rows"}`);
      } else {
        setComparisonNotice("Comparison matrix rows saved successfully.");
      }
    } catch {
      setComparisonNotice("Network error while saving comparison rows.");
    } finally {
      setIsSavingComparison(false);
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
    setRenewalAllowance(1);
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
    const usdCents = tier.basePriceMinor ?? tier.priceUSDMinor ?? tier.priceMinor;
    setPriceDollars((usdCents / 100).toFixed(2));
    setPricePKR(tier.pricePKRMinor && tier.pricePKRMinor > 0 ? (tier.pricePKRMinor / 100).toFixed(0) : "");
    setPriceINR(tier.priceINRMinor && tier.priceINRMinor > 0 ? (tier.priceINRMinor / 100).toFixed(0) : "");
    setDurationDays(tier.durationDays);
    setCourseAllowance(tier.courseAllowance);
    setRenewalAllowance(tier.renewalAllowance ?? 1);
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

    const payload: any = {};
    if (!editingTier) {
      payload.name = name.trim();
      payload.slug = slug.trim().toLowerCase();
      payload.description = description.trim() || null;
      payload.priceMinor = priceMinor;
      payload.pricePKRMinor = pricePKRMinor;
      payload.priceINRMinor = priceINRMinor;
      payload.durationDays = parseInt(String(durationDays), 10) || 30;
      payload.courseAllowance = isUnlimited ? 0 : parseInt(String(courseAllowance), 10) || 0;
      const parsedRenewal = parseInt(String(renewalAllowance), 10);
      payload.renewalAllowance = isUnlimited ? 0 : Number.isNaN(parsedRenewal) ? 1 : Math.max(0, parsedRenewal);
      payload.isUnlimited = isUnlimited;
      payload.accessMode = accessMode;
      payload.benefits = benefits;
      payload.displayOrder = parseInt(String(displayOrder), 10) || 0;
      payload.isActive = isActive;
      payload.isFeatured = isFeatured;
      payload.badgeText = badgeText.trim() || null;
    } else {
      if (canEditPricing) {
        payload.priceMinor = priceMinor;
        payload.pricePKRMinor = pricePKRMinor;
        payload.priceINRMinor = priceINRMinor;
      }
      if (canEditMetadata) {
        payload.name = name.trim();
        payload.slug = slug.trim().toLowerCase();
        payload.description = description.trim() || null;
        payload.durationDays = parseInt(String(durationDays), 10) || 30;
        payload.courseAllowance = isUnlimited ? 0 : parseInt(String(courseAllowance), 10) || 0;
        const parsedRenewalEdit = parseInt(String(renewalAllowance), 10);
        payload.renewalAllowance = isUnlimited ? 0 : Number.isNaN(parsedRenewalEdit) ? 1 : Math.max(0, parsedRenewalEdit);
        payload.isUnlimited = isUnlimited;
        payload.accessMode = accessMode;
        payload.benefits = benefits;
        payload.displayOrder = parseInt(String(displayOrder), 10) || 0;
        payload.isActive = isActive;
        payload.isFeatured = isFeatured;
        payload.badgeText = badgeText.trim() || null;
      }
    }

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

  if (!isLoading && !canView) {
    return (
      <div className="p-8 max-w-lg mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mx-auto text-rose-400">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-white">Access Denied</h2>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          You do not have permission to view or manage membership tiers (<code className="text-rose-300">membership.tiers.view</code> required).
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b dark:border-[#272732] border-stone-200">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-violet-400 uppercase tracking-wider mb-1">
            <Layers className="w-3.5 h-3.5" />
            <span>Commerce &amp; Monetization</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Membership Tiers</h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            Configure dynamic subscription plans, pricing, course allowances, and commercial snapshots.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {!canManage && (
            <span className="px-2.5 py-1 rounded-full dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400 text-xs font-mono border dark:border-[#272732] border-stone-300">
              Read-Only
            </span>
          )}

          {canViewAccessMatrix && (
            <Link
              href="/admin/access-matrix"
              className="px-3.5 py-2.5 rounded-xl dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-violet-400 border border-violet-500/30 text-xs font-semibold transition-colors flex items-center gap-2"
            >
              <Layers className="w-4 h-4 text-violet-400" />
              <span>Access Matrix</span>
            </Link>
          )}

          <button
            type="button"
            onClick={loadTiers}
            className="p-2.5 rounded-xl dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-200 text-xs transition-colors cursor-pointer"
            title="Refresh Tiers"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin text-violet-400" : ""}`} />
          </button>

          {canCreate && (
            <button
              onClick={handleOpenCreate}
              className="px-4 py-2.5 bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-violet-950/40 transition-all flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ Add Plan Tier</span>
            </button>
          )}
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
            <div key={i} className="h-64 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 animate-pulse" />
          ))}
        </div>
      ) : tiers.length === 0 ? (
        <div className="p-12 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 text-center space-y-3">
          <Layers className="w-10 h-10 text-zinc-600 mx-auto" />
          <h3 className="text-base font-semibold text-stone-700 dark:text-stone-300">No membership tiers configured</h3>
          <p className="text-xs text-stone-400 dark:text-stone-500 max-w-md mx-auto">
            Click &quot;+ Add Plan Tier&quot; above to create your first subscription tier.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {tiers.map((tier) => (
            <div
              key={tier.id}
              className={`p-6 rounded-2xl dark:bg-[#12121a] bg-white border transition-all flex flex-col justify-between space-y-5 ${
                tier.isFeatured
                  ? "border-violet-500/80 shadow-lg shadow-violet-950/30"
                  : "dark:border-[#272732] border-stone-200 hover:dark:border-[#272732] hover:border-stone-300"
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-stone-400 dark:text-stone-500 font-bold">#{tier.displayOrder}</span>
                    <span className="font-bold text-stone-900 dark:text-stone-100 text-base">{tier.name}</span>
                  </div>
                  {tier.badgeText && (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-violet-600 text-white">
                      {tier.badgeText}
                    </span>
                  )}
                </div>

                {/* Regional Pricing Matrix */}
                <div className="space-y-1.5 py-2.5 px-3 rounded-lg bg-stone-100 dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] font-mono text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-stone-500 dark:text-stone-400 font-sans font-medium flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-violet-400 shrink-0" />
                      USD (Global):
                    </span>
                    <span className="font-bold text-stone-900 dark:text-stone-100">
                      ${((tier.basePriceMinor ?? tier.priceUSDMinor ?? tier.priceMinor) / 100).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-stone-500 dark:text-stone-400 font-sans font-medium flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                      PKR (Pakistan):
                    </span>
                    {tier.pricePKRMinor && tier.pricePKRMinor > 0 ? (
                      <span className="font-bold text-emerald-400">
                        Rs {(tier.pricePKRMinor / 100).toLocaleString()}
                      </span>
                    ) : (
                      <span className="text-[10px] text-amber-500 font-normal italic">
                        Unconfigured
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-stone-500 dark:text-stone-400 font-sans font-medium flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                      INR (India):
                    </span>
                    {tier.priceINRMinor && tier.priceINRMinor > 0 ? (
                      <span className="font-bold text-amber-400">
                        ₹{(tier.priceINRMinor / 100).toLocaleString()}
                      </span>
                    ) : (
                      <span className="text-[10px] text-amber-500 font-normal italic">
                        Unconfigured
                      </span>
                    )}
                  </div>
                  <div className="pt-1.5 border-t border-stone-200 dark:border-[#272732] text-[10px] text-stone-400 flex justify-between font-sans">
                    <span>Duration:</span>
                    <span className="font-mono text-stone-300 font-semibold">{tier.durationDays} Days</span>
                  </div>
                </div>

                <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed min-h-[32px]">
                  {tier.description || "No description provided."}
                </p>

                <div className="space-y-2 pt-3 border-t dark:border-[#272732] border-stone-200 text-xs">
                  <div className="flex items-center gap-2 text-stone-800 dark:text-stone-200">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>
                      {tier.isUnlimited ? "Unlimited courses" : `${tier.courseAllowance} Initial / ${tier.renewalAllowance ?? 1} Renewal Credits`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-stone-500 dark:text-stone-400">
                    <span className="font-mono text-[11px] text-stone-400 dark:text-stone-500">Slug:</span>
                    <span className="font-mono text-[11px] text-stone-700 dark:text-stone-300">{tier.slug}</span>
                  </div>
                  <div className="flex items-center gap-2 text-stone-500 dark:text-stone-400">
                    <span className="font-mono text-[11px] text-stone-400 dark:text-stone-500">Status:</span>
                    <span className={`text-[11px] font-bold ${tier.isActive ? "text-emerald-400" : "text-stone-400 dark:text-stone-500"}`}>
                      {tier.isActive ? "ACTIVE" : "INACTIVE"}
                    </span>
                  </div>
                </div>
              </div>

              {(canEdit || canDeprecate) && (
                <div className="flex items-center gap-2 pt-4 border-t dark:border-[#272732] border-stone-200">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(tier)}
                      className="flex-1 py-2 px-3 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400" />
                      <span>Edit Plan</span>
                    </button>
                  )}
                  {canDeprecate && (
                    <button
                      type="button"
                      onClick={() => handleDelete(tier)}
                      className="p-2 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-rose-950/40 text-stone-500 dark:text-stone-400 hover:text-rose-400 border dark:border-[#272732] border-stone-300 transition-colors cursor-pointer"
                      title="Archive / Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Plan Comparison Table Builder */}
      <div className="p-6 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b dark:border-[#272732] border-stone-200">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-violet-400 uppercase tracking-wider mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Public Storefront Merchandising</span>
            </div>
            <h2 className="text-lg font-bold text-white">Membership Comparison Builder</h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Customize the feature rows displayed on the public /subscribe plan comparison table. Factual rows (Access Mode, Allowance, Duration, Price) are derived automatically.
            </p>
          </div>

          {canEditComparisonMatrix && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const newRow = {
                    id: `custom_${Date.now()}`,
                    featureName: "New Feature",
                    freeTierValue: "—",
                    tierValues: {},
                  };
                  setCustomComparisonRows([...customComparisonRows, newRow]);
                }}
                className="px-3 py-2 rounded-xl dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 border dark:border-[#272732] border-stone-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-violet-400" />
                <span>Add Feature Row</span>
              </button>

              <button
                type="button"
                onClick={handleSaveComparison}
                disabled={isSavingComparison}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer"
              >
                {isSavingComparison ? (
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>Save Comparison Table</span>
              </button>
            </div>
          )}
        </div>

        {comparisonNotice && (
          <div className="p-3 rounded-xl bg-violet-950/40 border border-violet-700/40 text-violet-300 text-xs flex items-center justify-between">
            <span>{comparisonNotice}</span>
            <button onClick={() => setComparisonNotice(null)} className="underline text-[11px]">Dismiss</button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-stone-700 dark:text-stone-300">
            <thead>
              <tr className="border-b dark:border-[#272732] border-stone-200 text-stone-500 dark:text-stone-400 uppercase font-mono text-[11px]">
                <th className="py-2.5 px-3 min-w-[180px]">Feature Name</th>
                <th className="py-2.5 px-3 min-w-[140px]">Free Tier Value</th>
                {tiers.map((t) => (
                  <th key={t.id} className="py-2.5 px-3 min-w-[150px] text-stone-700 dark:text-stone-300">
                    {t.name}
                  </th>
                ))}
                {canEditComparisonMatrix && <th className="py-2.5 px-3 w-16 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y dark:divide-[#272732] divide-stone-200 font-sans">
              {customComparisonRows.map((row, idx) => (
                <tr key={row.id || idx} className="hover:dark:bg-[#181824] hover:bg-stone-100/10 transition-colors">
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      disabled={!canEditComparisonMatrix}
                      value={row.featureName}
                      onChange={(e) => {
                        const updated = [...customComparisonRows];
                        updated[idx].featureName = e.target.value;
                        setCustomComparisonRows(updated);
                      }}
                      className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2 text-xs text-stone-900 dark:text-white focus:border-violet-500 font-medium disabled:opacity-75 disabled:cursor-not-allowed"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      disabled={!canEditComparisonMatrix}
                      value={row.freeTierValue}
                      onChange={(e) => {
                        const updated = [...customComparisonRows];
                        updated[idx].freeTierValue = e.target.value;
                        setCustomComparisonRows(updated);
                      }}
                      className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2 text-xs text-stone-700 dark:text-stone-300 focus:border-violet-500 disabled:opacity-75 disabled:cursor-not-allowed"
                    />
                  </td>
                  {tiers.map((t) => (
                    <td key={t.id} className="py-2 px-3">
                      <input
                        type="text"
                        disabled={!canEditComparisonMatrix}
                        value={
                          row.tierValues?.[t.id] ??
                          row.tierValues?.[t.slug] ??
                          row.tierValues?.[t.slug.toLowerCase()] ??
                          "Included"
                        }
                        onChange={(e) => {
                          const updated = [...customComparisonRows];
                          if (!updated[idx].tierValues) updated[idx].tierValues = {};
                          updated[idx].tierValues[t.id] = e.target.value;
                          setCustomComparisonRows(updated);
                        }}
                        className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2 text-xs text-stone-700 dark:text-stone-300 focus:border-violet-500 disabled:opacity-75 disabled:cursor-not-allowed"
                      />
                    </td>
                  ))}
                  {canEditComparisonMatrix && (
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          const updated = customComparisonRows.filter((_, i) => i !== idx);
                          setCustomComparisonRows(updated);
                        }}
                        className="p-1.5 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-rose-950/40 text-stone-500 dark:text-stone-400 hover:text-rose-400 border dark:border-[#272732] border-stone-300 transition-colors"
                        title="Delete row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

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
              <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Plan Name *</label>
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
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-stone-900 dark:text-stone-100 focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Slug (URL / Key) *</label>
              <input
                type="text"
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""))}
                placeholder="e.g. pro"
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 font-mono text-stone-900 dark:text-stone-100 focus:border-violet-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief summary of who this plan is best suited for..."
              className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-stone-900 dark:text-stone-100 focus:border-violet-500"
            />
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Price (USD) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={priceDollars}
                onChange={(e) => setPriceDollars(e.target.value)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 font-mono text-stone-900 dark:text-stone-100 focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Duration (Days) *</label>
              <input
                type="number"
                min="1"
                required
                value={durationDays}
                onChange={(e) => setDurationDays(parseInt(e.target.value, 10) || 30)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 font-mono text-stone-900 dark:text-stone-100 focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Initial Allowance (First Buy)</label>
              <input
                type="number"
                min="0"
                disabled={isUnlimited}
                value={isUnlimited ? 0 : courseAllowance}
                onChange={(e) => setCourseAllowance(parseInt(e.target.value, 10) || 0)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 font-mono text-stone-900 dark:text-stone-100 disabled:opacity-40 focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Renewal Allowance (DEC-030)</label>
              <input
                type="number"
                min="0"
                disabled={isUnlimited}
                value={isUnlimited ? 0 : renewalAllowance}
                onChange={(e) => setRenewalAllowance(parseInt(e.target.value, 10) || 0)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 font-mono text-stone-900 dark:text-stone-100 disabled:opacity-40 focus:border-violet-500"
              />
            </div>
          </div>

          {/* Visual Radio Cards for Access Mode */}
          <div className="space-y-2">
            <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">
              Curriculum Access Mode *
            </label>
            <div className="grid grid-cols-1 gap-2.5">
              {[
                {
                  value: "SELECTED_COURSE_RULES",
                  title: "1. Selected Courses (Rule-Based)",
                  desc: "Membership access is determined per-course through CourseAccessRule / Access Matrix. Fail-closed: missing rule = NO membership access. Rules can configure Direct Included (no allowance spent) or Allowance Eligible (costs allowance credits).",
                },
                {
                  value: "ALL_PUBLISHED_COURSES_INCLUDED",
                  title: "2. All Published Courses Included (Elite / All-Access Pass)",
                  desc: "Subscribers automatically get instant direct access to all published courses while active. NO allowance credits are spent. Allowance count is not consumed.",
                },
                {
                  value: "UNLIMITED_ALLOWANCE",
                  title: "3. Credit-Based Catalog Selection (Allowance Redemption)",
                  desc: "Subscribers can unlock ANY published course from the catalog by spending allowance credits. NOT FREE: Each course costs allowance credits. Fail-safe: Once allowance is exhausted, courses require purchase or upgrade.",
                },
              ].map((opt) => (
                <div
                  key={opt.value}
                  onClick={() => setAccessMode(opt.value)}
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-start gap-3 ${
                    accessMode === opt.value
                      ? "bg-violet-950/40 border-violet-500 shadow-md shadow-violet-950/20"
                      : "dark:bg-[#181824] bg-stone-100 dark:border-[#272732] border-stone-200 hover:dark:border-[#272732] hover:border-stone-300"
                  }`}
                >
                  <input
                    type="radio"
                    name="accessMode"
                    checked={accessMode === opt.value}
                    onChange={() => setAccessMode(opt.value)}
                    className="mt-0.5 text-violet-600 focus:ring-violet-500 cursor-pointer"
                  />
                  <div className="space-y-0.5">
                    <span className="font-bold text-stone-900 dark:text-stone-100 text-xs block">{opt.title}</span>
                    <span className="text-[11px] text-stone-500 dark:text-stone-400 block leading-relaxed">{opt.desc}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Regional Price Overrides */}
          <div className="p-3.5 rounded-xl dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-800 dark:text-stone-200 uppercase tracking-wider">
                Regional Price Overrides (Optional)
              </span>
              <span className="text-[10px] text-stone-400 dark:text-stone-500">
                Fallback: USD default price
              </span>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                  Pakistan Price (PKR Rs)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs text-stone-400 dark:text-stone-500 font-mono">Rs</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={pricePKR}
                    onChange={(e) => setPricePKR(e.target.value)}
                    placeholder="e.g. 1999"
                    className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 pl-9 font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500"
                  />
                </div>
                <span className="text-[10px] text-stone-400 dark:text-stone-500 mt-0.5 block">
                  Leave blank to use default USD price.
                </span>
              </div>

              <div>
                <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                  India Price (INR ₹)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs text-stone-400 dark:text-stone-500 font-mono">₹</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={priceINR}
                    onChange={(e) => setPriceINR(e.target.value)}
                    placeholder="e.g. 799"
                    className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 pl-8 font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-amber-500"
                  />
                </div>
                <span className="text-[10px] text-stone-400 dark:text-stone-500 mt-0.5 block">
                  Leave blank to use default USD price.
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isUnlimited}
                onChange={(e) => setIsUnlimited(e.target.checked)}
                className="rounded dark:border-[#272732] border-stone-300 dark:bg-[#12121a] bg-stone-50 text-violet-600 focus:ring-violet-500"
              />
              <span className="text-stone-700 dark:text-stone-300 font-medium">Unlimited Courses (No Allowance Limit)</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                className="rounded dark:border-[#272732] border-stone-300 dark:bg-[#12121a] bg-stone-50 text-violet-600 focus:ring-violet-500"
              />
              <span className="text-stone-700 dark:text-stone-300 font-medium">Featured (Highlight Card)</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="rounded dark:border-[#272732] border-stone-300 dark:bg-[#12121a] bg-stone-50 text-violet-600 focus:ring-violet-500"
              />
              <span className="text-stone-700 dark:text-stone-300 font-medium">Active (Visible to Students)</span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Badge Text (Optional)</label>
              <input
                type="text"
                value={badgeText}
                onChange={(e) => setBadgeText(e.target.value)}
                placeholder="e.g. MOST POPULAR, BEST VALUE"
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-stone-900 dark:text-stone-100 focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Display Order</label>
              <input
                type="number"
                value={displayOrder}
                onChange={(e) => setDisplayOrder(parseInt(e.target.value, 10) || 0)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 font-mono text-stone-900 dark:text-stone-100 focus:border-violet-500"
              />
            </div>
          </div>

          {/* Standard Benefit Checklist */}
          <div className="space-y-2 p-3.5 rounded-xl dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200">
            <span className="text-xs font-semibold text-stone-800 dark:text-stone-200 uppercase tracking-wider block">
              Standard Benefits Checklist
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {STANDARD_BENEFITS.map((b) => {
                const isSelected = benefitsText
                  .split("\n")
                  .map((line) => line.trim())
                  .includes(b);
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => toggleStandardBenefit(b)}
                    className={`flex items-center gap-2 p-2 rounded-lg text-left text-xs transition-colors cursor-pointer border ${
                      isSelected
                        ? "bg-violet-950/40 text-violet-300 border-violet-500/50"
                        : "dark:bg-[#12121a] bg-white text-stone-500 dark:text-stone-400 dark:border-[#272732] border-stone-200 hover:text-stone-800 dark:text-stone-200"
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded flex items-center justify-center border text-[10px] shrink-0 ${
                        isSelected
                          ? "bg-violet-600 border-violet-500 text-white"
                          : "dark:border-[#272732] border-stone-300 dark:bg-[#181824] bg-stone-50"
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                    <span className="truncate">{b}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Benefits Textarea */}
          <div>
            <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">
              All Active Benefits (One per line)
            </label>
            <textarea
              rows={3}
              value={benefitsText}
              onChange={(e) => setBenefitsText(e.target.value)}
              placeholder="Full HD video streaming&#10;Downloadable resources&#10;Multi-device sessions"
              className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 font-mono text-stone-900 dark:text-stone-100 focus:border-violet-500 leading-relaxed"
            />
          </div>

          {/* Configuration Health Validator */}
          {(() => {
            const healthIssues = getConfigurationHealth();
            const isHealthy = healthIssues.length === 0;
            return (
              <div
                className={`p-3.5 rounded-xl border flex items-start gap-2.5 ${
                  isHealthy
                    ? "bg-emerald-950/30 border-emerald-500/30 text-emerald-300"
                    : "bg-amber-950/30 border-amber-500/30 text-amber-300"
                }`}
              >
                {isHealthy ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5 text-xs">
                  <div className="font-bold flex items-center gap-2">
                    <span>Configuration Health:</span>
                    <span className="font-mono text-[11px] uppercase">
                      {isHealthy ? "Healthy" : "Attention Recommended"}
                    </span>
                  </div>
                  {isHealthy ? (
                    <p className="text-stone-500 dark:text-stone-400 text-[11px]">
                      Access mode, allowance quotas, and pricing consistency verified.
                    </p>
                  ) : (
                    <ul className="list-disc list-inside space-y-0.5 text-[11px] text-amber-200/90 pt-0.5">
                      {healthIssues.map((issue, idx) => (
                        <li key={idx}>{issue.message}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Live Student Preview Card */}
          <div className="p-4 rounded-xl dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase tracking-wider flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-violet-400" />
                <span>Live Student Preview (/subscribe)</span>
              </span>
              <div className="flex items-center gap-1 dark:bg-[#12121a] bg-stone-50 p-0.5 rounded-lg border dark:border-[#272732] border-stone-200 text-[10px] font-mono">
                {(["USD", "PKR", "INR"] as const).map((curr) => (
                  <button
                    key={curr}
                    type="button"
                    onClick={() => setPreviewRegion(curr)}
                    className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                      previewRegion === curr
                        ? "bg-violet-600 text-white font-bold"
                        : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
                    }`}
                  >
                    {curr}
                  </button>
                ))}
              </div>
            </div>

            {/* Preview Card Body */}
            <div className="p-5 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-base font-bold text-white">{name || "Untitled Tier"}</h4>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 line-clamp-2">
                    {description || "Access to high-performance curriculum tracks."}
                  </p>
                </div>
                {badgeText && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-violet-600 text-white border border-violet-400 shrink-0">
                    {badgeText}
                  </span>
                )}
              </div>

              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-black font-mono text-stone-900 dark:text-stone-100">
                  {previewRegion === "PKR"
                    ? pricePKR.trim()
                      ? `Rs ${Number(pricePKR).toLocaleString()}`
                      : `$${parseFloat(priceDollars || "0").toFixed(2)}`
                    : previewRegion === "INR"
                    ? priceINR.trim()
                      ? `₹${Number(priceINR).toLocaleString()}`
                      : `$${parseFloat(priceDollars || "0").toFixed(2)}`
                    : `$${parseFloat(priceDollars || "0").toFixed(2)}`}
                </span>
                <span className="text-xs text-stone-500 dark:text-stone-400 font-mono">/ {durationDays} Days</span>
              </div>

              <div className="text-[11px] text-emerald-400 font-mono flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {accessMode === "ALL_PUBLISHED_COURSES_INCLUDED"
                    ? "All Published Courses Included Directly"
                    : isUnlimited
                    ? "Unlimited Course Unlocks"
                    : `${courseAllowance} Course Credits Included`}
                </span>
              </div>

              {benefitsText.trim() && (
                <div className="space-y-1 pt-1 border-t dark:border-[#272732] border-stone-200">
                  {benefitsText
                    .split("\n")
                    .map((b) => b.trim())
                    .filter(Boolean)
                    .slice(0, 3)
                    .map((b, idx) => (
                      <div key={idx} className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300">
                        <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                        <span className="truncate">{b}</span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t dark:border-[#272732] border-stone-200">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-lg font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || (editingTier ? !canEdit : !canCreate)}
              className="px-5 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white rounded-lg font-bold shadow-md shadow-violet-950/40 cursor-pointer disabled:cursor-not-allowed"
            >
              {isSaving ? "Saving..." : editingTier ? "Update Plan" : "Create Plan"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
