"use client";

import React, { useState, useEffect } from "react";
import {
  Sparkles,
  Plus,
  Edit2,
  Archive,
  CheckCircle2,
  Clock,
  BookOpen,
  DollarSign,
  Users,
  Search,
  AlertCircle,
  Eye,
  Play,
  Pause,
  Award,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Modal } from "@/components/ui/Modal";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";

interface OfferItem {
  id: string;
  name: string;
  internalDescription: string | null;
  studentDescription: string | null;
  badge: string | null;
  status: "DRAFT" | "ACTIVE" | "PAUSED" | "ARCHIVED";
  durationDays: number;
  baseAllowance: number;
  bonusAllowance: number;
  priceMinor: number;
  currency: string;
  bonusLoyaltyPoints: number;
  eligibility: "FIRST_SUBSCRIPTION_ONLY" | "RETURNING_SUBSCRIBERS" | "EVERYONE";
  startDate: string | null;
  endDate: string | null;
  maxRedemptions: number | null;
  perUserLimit: number;
  redemptionCount: number;
  createdAt: string;
  _count?: {
    subscriptions: number;
  };
}

export default function AdminOffersPage() {
  const { hasCapability } = useAdminPermissions();
  const canCreate = hasCapability("commerce.offers.create");
  const canEdit = hasCapability("commerce.offers.edit");
  const canToggleActive = hasCapability("commerce.offers.toggle_active");
  const canDelete = hasCapability("commerce.offers.delete");
  const canManage = canCreate || canEdit || canToggleActive || canDelete;
  const canView =
    hasCapability("commerce.offers.view") ||
    hasCapability("commerce.offers.enter") ||
    canManage;
  const { success, error } = useToast();
  const [offers, setOffers] = useState<OfferItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingOffer, setEditingOffer] = useState<OfferItem | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form Fields
  const [name, setName] = useState("");
  const [internalDescription, setInternalDescription] = useState("");
  const [studentDescription, setStudentDescription] = useState("");
  const [badge, setBadge] = useState("");
  const [status, setStatus] = useState<"DRAFT" | "ACTIVE" | "PAUSED" | "ARCHIVED">("ACTIVE");
  const [durationDays, setDurationDays] = useState(45);
  const [baseAllowance, setBaseAllowance] = useState(3);
  const [bonusAllowance, setBonusAllowance] = useState(0);
  const [priceMinor, setPriceMinor] = useState(0);
  const [bonusLoyaltyPoints, setBonusLoyaltyPoints] = useState(0);
  const [eligibility, setEligibility] = useState<
    "FIRST_SUBSCRIPTION_ONLY" | "RETURNING_SUBSCRIBERS" | "EVERYONE"
  >("EVERYONE");
  const [perUserLimit, setPerUserLimit] = useState(1);
  const [maxRedemptions, setMaxRedemptions] = useState<string>("");

  const loadOffers = async () => {
    try {
      setIsLoading(true);
      const res = await fetch("/api/admin/offers", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setOffers(data.offers || []);
      } else {
        error("Failed to load offers.");
      }
    } catch {
      error("Failed to connect to server.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadOffers();
  }, []);

  const openCreateModal = () => {
    setEditingOffer(null);
    setName("");
    setInternalDescription("");
    setStudentDescription("");
    setBadge("");
    setStatus("ACTIVE");
    setDurationDays(45);
    setBaseAllowance(3);
    setBonusAllowance(0);
    setPriceMinor(0);
    setBonusLoyaltyPoints(0);
    setEligibility("EVERYONE");
    setPerUserLimit(1);
    setMaxRedemptions("");
    setIsModalOpen(true);
  };

  const openEditModal = (item: OfferItem) => {
    setEditingOffer(item);
    setName(item.name);
    setInternalDescription(item.internalDescription || "");
    setStudentDescription(item.studentDescription || "");
    setBadge(item.badge || "");
    setStatus(item.status);
    setDurationDays(item.durationDays);
    setBaseAllowance(item.baseAllowance);
    setBonusAllowance(item.bonusAllowance);
    setPriceMinor(item.priceMinor);
    setBonusLoyaltyPoints(item.bonusLoyaltyPoints);
    setEligibility(item.eligibility);
    setPerUserLimit(item.perUserLimit);
    setMaxRedemptions(item.maxRedemptions !== null ? String(item.maxRedemptions) : "");
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!name.trim()) {
      error("Offer name is required.");
      return;
    }

    try {
      setIsSubmitting(true);
      const payload = {
        name: name.trim(),
        internalDescription: internalDescription.trim() || null,
        studentDescription: studentDescription.trim() || null,
        badge: badge.trim() || null,
        status,
        durationDays: Number(durationDays) || 45,
        baseAllowance: Number(baseAllowance) || 3,
        bonusAllowance: Number(bonusAllowance) || 0,
        priceMinor: Number(priceMinor) || 0,
        currency: "USD",
        bonusLoyaltyPoints: Number(bonusLoyaltyPoints) || 0,
        eligibility,
        perUserLimit: Number(perUserLimit) || 1,
        maxRedemptions: maxRedemptions.trim() ? Number(maxRedemptions) : null,
      };

      const url = editingOffer ? `/api/admin/offers/${editingOffer.id}` : "/api/admin/offers";
      const method = editingOffer ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        success(editingOffer ? "Offer updated successfully!" : "Offer created successfully!");
        setIsModalOpen(false);
        loadOffers();
      } else {
        error(data.error || "Failed to save offer.");
      }
    } catch {
      error("Network error saving offer.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (item: OfferItem) => {
    const newStatus = item.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
    try {
      const res = await fetch(`/api/admin/offers/${item.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        success(`Offer marked as ${newStatus}.`);
        loadOffers();
      }
    } catch {
      error("Failed to update status.");
    }
  };

  const handleArchive = async (item: OfferItem) => {
    if (!confirm(`Are you sure you want to archive "${item.name}"? Historical subscriber records will be preserved.`)) {
      return;
    }

    try {
      const res = await fetch(`/api/admin/offers/${item.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        success("Offer archived.");
        loadOffers();
      }
    } catch {
      error("Failed to archive offer.");
    }
  };

  const filteredOffers = offers.filter((o) => {
    if (statusFilter !== "ALL" && o.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        o.name.toLowerCase().includes(q) ||
        (o.internalDescription && o.internalDescription.toLowerCase().includes(q)) ||
        (o.badge && o.badge.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const activeCount = offers.filter((o) => o.status === "ACTIVE").length;
  const totalRedemptions = offers.reduce((acc, o) => acc + (o.redemptionCount || 0), 0);

  return (
    <div className="space-y-6 animate-fade-in max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b dark:border-[#272732] border-stone-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-amber-400" />
            <span>Offers &amp; Promotions</span>
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            Configure student membership plans, course allowances, loyalty point bonuses, and promotion eligibility.
          </p>
        </div>

        {canCreate && (
          <button
            onClick={openCreateModal}
            className="px-4 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-zinc-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-2 cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Offer</span>
          </button>
        )}
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xl flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-stone-900 dark:text-stone-100">{activeCount}</div>
            <div className="text-xs text-stone-500 dark:text-stone-400 font-medium">Active Offers</div>
          </div>
        </div>

        <div className="p-5 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xl flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-stone-900 dark:text-stone-100">{totalRedemptions}</div>
            <div className="text-xs text-stone-500 dark:text-stone-400 font-medium">Total Activations</div>
          </div>
        </div>

        <div className="p-5 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xl flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-400 shrink-0">
            <Award className="w-6 h-6" />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-stone-900 dark:text-stone-100">{offers.length}</div>
            <div className="text-xs text-stone-500 dark:text-stone-400 font-medium">Total Catalog Offers</div>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
        <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto">
          {["ALL", "ACTIVE", "PAUSED", "DRAFT", "ARCHIVED"].map((tab) => (
            <button
              key={tab}
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                statusFilter === tab
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#181824] hover:bg-stone-100"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-stone-400 dark:text-stone-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search offers..."
            className="w-full pl-9 pr-3 py-2 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-xs text-stone-800 dark:text-stone-200 focus:border-amber-500"
          />
        </div>
      </div>

      {/* Offers Table */}
      <div className="rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xl overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-stone-400 dark:text-stone-500 text-xs font-mono">
            Loading offer catalog...
          </div>
        ) : filteredOffers.length === 0 ? (
          <div className="p-8 text-center text-stone-400 dark:text-stone-500 text-xs">
            No offers found matching your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="dark:bg-[#181824] bg-stone-50 border-b dark:border-[#272732] border-stone-200 text-[11px] font-mono text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                <tr>
                  <th className="py-3.5 px-4">Offer Details</th>
                  <th className="py-3.5 px-4">Duration</th>
                  <th className="py-3.5 px-4">Allowance</th>
                  <th className="py-3.5 px-4">Price</th>
                  <th className="py-3.5 px-4">Loyalty Pts</th>
                  <th className="py-3.5 px-4">Eligibility</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Redemptions</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-[#272732] divide-stone-200">
                {filteredOffers.map((item) => {
                  const isFree = item.priceMinor === 0;
                  const priceFormatted = isFree
                    ? "Free"
                    : `$${(item.priceMinor / 100).toFixed(2)}`;

                  return (
                    <tr
                      key={item.id}
                      className="hover:dark:bg-[#181824] hover:bg-stone-100/30 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-stone-900 dark:text-stone-100 text-sm">
                              {item.name}
                            </span>
                            {item.badge && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-amber-500/10 text-amber-300 border border-amber-500/30">
                                {item.badge}
                              </span>
                            )}
                          </div>
                          {item.studentDescription && (
                            <p className="text-[11px] text-stone-500 dark:text-stone-400 line-clamp-1 max-w-xs">
                              {item.studentDescription}
                            </p>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-mono text-stone-700 dark:text-stone-300">
                        {item.durationDays} Days
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="font-semibold text-stone-800 dark:text-stone-200">
                          {item.baseAllowance} Courses
                        </span>
                        {item.bonusAllowance > 0 && (
                          <span className="text-[10px] text-amber-400 ml-1">
                            (+{item.bonusAllowance} Bonus)
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 font-mono font-bold text-stone-800 dark:text-stone-200">
                        {priceFormatted}
                      </td>

                      <td className="py-3.5 px-4 font-mono text-amber-400">
                        +{item.bonusLoyaltyPoints} pts
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase whitespace-nowrap ${
                            item.eligibility === "FIRST_SUBSCRIPTION_ONLY"
                              ? "bg-indigo-500/10 text-indigo-300 border border-indigo-500/30"
                              : item.eligibility === "RETURNING_SUBSCRIBERS"
                              ? "bg-purple-500/10 text-purple-300 border border-purple-500/30"
                              : "dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300"
                          }`}
                        >
                          {item.eligibility.replace(/_/g, " ")}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase border whitespace-nowrap ${
                            item.status === "ACTIVE"
                              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                              : item.status === "PAUSED"
                              ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                              : item.status === "ARCHIVED"
                              ? "bg-rose-500/10 text-rose-400 border-rose-500/30"
                              : "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400 dark:border-[#272732] border-stone-300"
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 font-mono text-stone-700 dark:text-stone-300">
                        {item.redemptionCount}
                        {item.maxRedemptions ? ` / ${item.maxRedemptions}` : ""}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        {(canToggleActive || canEdit || canDelete) && (
                          <div className="flex items-center justify-end gap-1.5">
                            {canToggleActive && (
                              <button
                                onClick={() => handleToggleStatus(item)}
                                className="p-1.5 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 transition-colors cursor-pointer"
                                title={item.status === "ACTIVE" ? "Pause Offer" : "Activate Offer"}
                              >
                                {item.status === "ACTIVE" ? (
                                  <Pause className="w-3.5 h-3.5 text-amber-400" />
                                ) : (
                                  <Play className="w-3.5 h-3.5 text-emerald-400" />
                                )}
                              </button>
                            )}

                            {canEdit && (
                              <button
                                onClick={() => openEditModal(item)}
                                className="p-1.5 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 transition-colors cursor-pointer"
                                title="Edit Offer Details"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {canDelete && item.status !== "ARCHIVED" && (
                              <button
                                onClick={() => handleArchive(item)}
                                className="p-1.5 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-rose-950/60 text-stone-500 dark:text-stone-400 hover:text-rose-300 transition-colors cursor-pointer"
                                title="Archive Offer"
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingOffer ? `Edit Offer: ${editingOffer.name}` : "Create New Subscription Offer"}
        description="Configure subscription benefits, course allowance quota, pricing, and student eligibility."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Offer Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Welcome Offer"
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Badge / Tag (Optional)
              </label>
              <input
                type="text"
                value={badge}
                onChange={(e) => setBadge(e.target.value)}
                placeholder="e.g. WELCOME OFFER, POPULAR"
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:border-amber-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
              Student-Facing Description
            </label>
            <input
              type="text"
              value={studentDescription}
              onChange={(e) => setStudentDescription(e.target.value)}
              placeholder="e.g. 45 days full access with 5 course selections included."
              className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:border-amber-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Duration (Days)
              </label>
              <input
                type="number"
                min={1}
                max={365}
                required
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 font-mono focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Base Course Allowance
              </label>
              <input
                type="number"
                min={1}
                max={50}
                required
                value={baseAllowance}
                onChange={(e) => setBaseAllowance(Number(e.target.value))}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 font-mono focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Bonus Course Allowance
              </label>
              <input
                type="number"
                min={0}
                max={20}
                value={bonusAllowance}
                onChange={(e) => setBonusAllowance(Number(e.target.value))}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 font-mono focus:border-amber-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Price in Cents (0 = Free)
              </label>
              <input
                type="number"
                min={0}
                value={priceMinor}
                onChange={(e) => setPriceMinor(Number(e.target.value))}
                placeholder="1900 = $19.00"
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 font-mono focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Bonus Loyalty Points
              </label>
              <input
                type="number"
                min={0}
                value={bonusLoyaltyPoints}
                onChange={(e) => setBonusLoyaltyPoints(Number(e.target.value))}
                placeholder="e.g. 50"
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 font-mono focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Eligibility
              </label>
              <select
                value={eligibility}
                onChange={(e) => setEligibility(e.target.value as any)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:border-amber-500"
              >
                <option value="EVERYONE">Everyone</option>
                <option value="FIRST_SUBSCRIPTION_ONLY">First Subscription Only (Welcome)</option>
                <option value="RETURNING_SUBSCRIBERS">Returning Subscribers Only</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:border-amber-500"
              >
                <option value="ACTIVE">Active</option>
                <option value="PAUSED">Paused</option>
                <option value="DRAFT">Draft</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Per-User Limit
              </label>
              <input
                type="number"
                min={1}
                value={perUserLimit}
                onChange={(e) => setPerUserLimit(Number(e.target.value))}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 font-mono focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Max Total Redemptions
              </label>
              <input
                type="number"
                min={1}
                value={maxRedemptions}
                onChange={(e) => setMaxRedemptions(e.target.value)}
                placeholder="Unlimited"
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 font-mono focus:border-amber-500"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t dark:border-[#272732] border-stone-200">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || (editingOffer ? !canEdit : !canCreate)}
              className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold rounded-xl text-xs transition-all shadow-lg shadow-amber-500/20 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? "Saving..." : editingOffer ? "Update Offer" : "Create Offer"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
