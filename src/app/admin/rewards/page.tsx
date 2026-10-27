"use client";

import React, { useState, useEffect } from "react";
import {
  Gift,
  Plus,
  Edit2,
  Archive,
  CheckCircle2,
  Clock,
  Search,
  AlertCircle,
  Play,
  Pause,
  Award,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  Users,
  Settings,
  Sparkles,
  XCircle,
  Check,
  ShieldAlert,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Modal } from "@/components/ui/Modal";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";

interface RewardItem {
  id: string;
  name: string;
  description: string | null;
  costPoints: number;
  rewardType: string;
  fulfillmentType: string;
  durationDays: number | null;
  courseAllowance: number | null;
  instructions: string | null;
  displayOrder: number;
  maxRedemptions: number | null;
  redemptionCount: number;
  icon: string | null;
  status: "ACTIVE" | "PAUSED" | "ARCHIVED";
  createdAt: string;
  _count?: {
    redemptions: number;
  };
}

interface RedemptionItem {
  id: string;
  userId: string;
  rewardId: string;
  pointsSpent: number;
  rewardNameSnapshot: string;
  rewardTypeSnapshot: string;
  fulfillmentType: string;
  status: "PENDING_FULFILLMENT" | "FULFILLED" | "CANCELLED";
  adminNotes: string | null;
  fulfilledAt: string | null;
  createdAt: string;
  user: {
    id: string;
    name: string | null;
    email: string | null;
    loyaltyPoints: number;
  };
  reward: {
    id: string;
    name: string;
    costPoints: number;
    rewardType: string;
    fulfillmentType: string;
    instructions: string | null;
  };
}

interface LoyaltySetting {
  id: string;
  referralProgramEnabled: boolean;
  referralQualificationRule: string;
  pointsPerQualifiedReferral: number;
}

export default function AdminRewardsPage() {
  const { success, error } = useToast();
  const { hasPermission } = useAdminPermissions();

  const canViewCatalog = hasPermission("commerce.loyalty.view");
  const canCreateCatalog = hasPermission("commerce.loyalty.catalog.create");
  const canEditCatalog = hasPermission("commerce.loyalty.catalog.edit");
  const canDeleteCatalog = hasPermission("commerce.loyalty.catalog.delete");
  const canViewRedemptions = hasPermission("commerce.loyalty.redemptions.view");
  const canFulfillRedemptions = hasPermission("commerce.loyalty.redemptions.fulfill");
  const canRejectRedemptions = hasPermission("commerce.loyalty.redemptions.reject");
  const canManageSettings = hasPermission("commerce.loyalty.settings.manage");

  const [activeTab, setActiveTab] = useState<"catalog" | "redemptions" | "settings">("catalog");

  // Catalog State
  const [rewards, setRewards] = useState<RewardItem[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(true);
  const [catalogFilter, setCatalogFilter] = useState<string>("ACTIVE");
  const [catalogSearch, setCatalogSearch] = useState("");

  // Reward Modal State
  const [isRewardModalOpen, setIsRewardModalOpen] = useState(false);
  const [editingReward, setEditingReward] = useState<RewardItem | null>(null);
  const [isSubmittingReward, setIsSubmittingReward] = useState(false);

  // Reward Form Fields
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [costPoints, setCostPoints] = useState(250);
  const [rewardType, setRewardType] = useState<"FREE_SUBSCRIPTION" | "CUSTOM">("FREE_SUBSCRIPTION");
  const [fulfillmentType, setFulfillmentType] = useState<"AUTOMATIC" | "MANUAL">("AUTOMATIC");
  const [durationDays, setDurationDays] = useState(45);
  const [courseAllowance, setCourseAllowance] = useState(3);
  const [instructions, setInstructions] = useState("");
  const [displayOrder, setDisplayOrder] = useState(0);
  const [maxRedemptions, setMaxRedemptions] = useState<string>("");
  const [rewardStatus, setRewardStatus] = useState<"ACTIVE" | "PAUSED" | "ARCHIVED">("ACTIVE");

  // Redemptions Queue State
  const [redemptions, setRedemptions] = useState<RedemptionItem[]>([]);
  const [isLoadingRedemptions, setIsLoadingRedemptions] = useState(false);
  const [redemptionFilter, setRedemptionFilter] = useState<string>("PENDING_FULFILLMENT");

  // Redemption Action Modal
  const [isActionModalOpen, setIsActionModalOpen] = useState(false);
  const [selectedRedemption, setSelectedRedemption] = useState<RedemptionItem | null>(null);
  const [actionType, setActionType] = useState<"FULFILL" | "CANCEL_AND_REFUND">("FULFILL");
  const [adminNotes, setAdminNotes] = useState("");
  const [isProcessingAction, setIsProcessingAction] = useState(false);

  // Settings State
  const [loyaltySetting, setLoyaltySetting] = useState<LoyaltySetting | null>(null);
  const [isLoadingSettings, setIsLoadingSettings] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [refProgramEnabled, setRefProgramEnabled] = useState(true);
  const [pointsPerReferral, setPointsPerReferral] = useState(50);

  // Load Rewards
  const loadRewards = async () => {
    try {
      setIsLoadingCatalog(true);
      const res = await fetch("/api/admin/rewards", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setRewards(data.rewards || []);
      } else {
        error("Failed to load rewards catalog.");
      }
    } catch {
      error("Failed to connect to server.");
    } finally {
      setIsLoadingCatalog(false);
    }
  };

  // Load Redemptions
  const loadRedemptions = async (filter?: string) => {
    try {
      setIsLoadingRedemptions(true);
      const url = filter && filter !== "ALL"
        ? `/api/admin/rewards/redemptions?status=${encodeURIComponent(filter)}`
        : "/api/admin/rewards/redemptions";
      const res = await fetch(url, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setRedemptions(data.redemptions || []);
      } else {
        error("Failed to load redemptions.");
      }
    } catch {
      error("Failed to connect to server.");
    } finally {
      setIsLoadingRedemptions(false);
    }
  };

  // Load Settings
  const loadSettings = async () => {
    try {
      setIsLoadingSettings(true);
      const res = await fetch("/api/admin/loyalty/settings", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.setting) {
          setLoyaltySetting(data.setting);
          setRefProgramEnabled(data.setting.referralProgramEnabled);
          setPointsPerReferral(data.setting.pointsPerQualifiedReferral);
        }
      }
    } catch {
      error("Failed to load loyalty settings.");
    } finally {
      setIsLoadingSettings(false);
    }
  };

  useEffect(() => {
    loadRewards();
    loadRedemptions(redemptionFilter);
    loadSettings();
  }, []);

  const openCreateModal = () => {
    setEditingReward(null);
    setName("");
    setDescription("");
    setCostPoints(250);
    setRewardType("FREE_SUBSCRIPTION");
    setFulfillmentType("AUTOMATIC");
    setDurationDays(45);
    setCourseAllowance(3);
    setInstructions("");
    setDisplayOrder(rewards.length);
    setMaxRedemptions("");
    setRewardStatus("ACTIVE");
    setIsRewardModalOpen(true);
  };

  const openEditModal = (reward: RewardItem) => {
    setEditingReward(reward);
    setName(reward.name);
    setDescription(reward.description || "");
    setCostPoints(reward.costPoints);
    setRewardType(reward.rewardType as any);
    setFulfillmentType(reward.fulfillmentType as any);
    setDurationDays(reward.durationDays || 45);
    setCourseAllowance(reward.courseAllowance || 3);
    setInstructions(reward.instructions || "");
    setDisplayOrder(reward.displayOrder);
    setMaxRedemptions(reward.maxRedemptions ? String(reward.maxRedemptions) : "");
    setRewardStatus(reward.status);
    setIsRewardModalOpen(true);
  };

  const handleSaveReward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingReward && !canEditCatalog) {
      error("You lack permission to edit rewards (commerce.loyalty.catalog.edit required).");
      return;
    }
    if (!editingReward && !canCreateCatalog) {
      error("You lack permission to create rewards (commerce.loyalty.catalog.create required).");
      return;
    }
    if (!name.trim()) {
      error("Reward name is required.");
      return;
    }
    if (costPoints <= 0) {
      error("Points cost must be greater than 0.");
      return;
    }

    try {
      setIsSubmittingReward(true);

      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        costPoints: Number(costPoints),
        rewardType,
        fulfillmentType: rewardType === "FREE_SUBSCRIPTION" ? "AUTOMATIC" : fulfillmentType,
        durationDays: rewardType === "FREE_SUBSCRIPTION" ? Number(durationDays) : null,
        courseAllowance: rewardType === "FREE_SUBSCRIPTION" ? Number(courseAllowance) : null,
        instructions: instructions.trim() || null,
        displayOrder: Number(displayOrder) || 0,
        maxRedemptions: maxRedemptions ? Number(maxRedemptions) : null,
        status: rewardStatus,
      };

      const url = editingReward
        ? `/api/admin/rewards/${editingReward.id}`
        : "/api/admin/rewards";
      const method = editingReward ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (res.ok) {
        success(editingReward ? "Reward updated successfully." : "Reward created successfully.");
        setIsRewardModalOpen(false);
        loadRewards();
      } else {
        error(data.error || "Failed to save reward.");
      }
    } catch {
      error("Failed to connect to server.");
    } finally {
      setIsSubmittingReward(false);
    }
  };

  const handleTogglePause = async (reward: RewardItem) => {
    if (!canEditCatalog) {
      error("You lack permission to modify reward status (commerce.loyalty.catalog.edit required).");
      return;
    }
    const nextStatus = reward.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
    try {
      const res = await fetch(`/api/admin/rewards/${reward.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        success(`Reward marked as ${nextStatus.toLowerCase()}.`);
        loadRewards();
      } else {
        error("Failed to update status.");
      }
    } catch {
      error("Failed to update status.");
    }
  };

  const handleArchive = async (reward: RewardItem) => {
    if (!canDeleteCatalog) {
      error("You lack permission to archive rewards (commerce.loyalty.catalog.delete required).");
      return;
    }
    if (!confirm(`Are you sure you want to archive "${reward.name}"? It will no longer appear in the catalog.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/admin/rewards/${reward.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        success("Reward archived.");
        loadRewards();
      } else {
        error("Failed to archive reward.");
      }
    } catch {
      error("Failed to archive reward.");
    }
  };

  const handleReorder = async (reward: RewardItem, direction: "up" | "down") => {
    const currentOrder = reward.displayOrder;
    const newOrder = direction === "up" ? Math.max(0, currentOrder - 1) : currentOrder + 1;
    try {
      const res = await fetch(`/api/admin/rewards/${reward.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayOrder: newOrder }),
      });
      if (res.ok) {
        loadRewards();
      }
    } catch {
      error("Failed to reorder reward.");
    }
  };

  // Open Action Modal for Redemption
  const openActionModal = (redemption: RedemptionItem, type: "FULFILL" | "CANCEL_AND_REFUND") => {
    setSelectedRedemption(redemption);
    setActionType(type);
    setAdminNotes("");
    setIsActionModalOpen(true);
  };

  const handleExecuteRedemptionAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRedemption) return;
    if (actionType === "FULFILL" && !canFulfillRedemptions) {
      error("You lack permission to fulfill redemptions (commerce.loyalty.redemptions.fulfill required).");
      return;
    }
    if (actionType === "CANCEL_AND_REFUND" && !canRejectRedemptions) {
      error("You lack permission to reject/refund redemptions (commerce.loyalty.redemptions.reject required).");
      return;
    }

    try {
      setIsProcessingAction(true);
      const res = await fetch(`/api/admin/rewards/redemptions/${selectedRedemption.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: actionType,
          adminNotes: adminNotes.trim() || undefined,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        success(data.message || "Action processed successfully.");
        setIsActionModalOpen(false);
        loadRedemptions(redemptionFilter);
      } else {
        error(data.error || "Failed to process action.");
      }
    } catch {
      error("Failed to connect to server.");
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSettings) {
      error("You lack permission to update loyalty settings (commerce.loyalty.settings.manage required).");
      return;
    }
    try {
      setIsSavingSettings(true);
      const res = await fetch("/api/admin/loyalty/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referralProgramEnabled: refProgramEnabled,
          pointsPerQualifiedReferral: Number(pointsPerReferral),
        }),
      });

      const data = await res.json();
      if (res.ok) {
        success("Loyalty & Referral settings updated successfully.");
        setLoyaltySetting(data.setting);
      } else {
        error(data.error || "Failed to update settings.");
      }
    } catch {
      error("Failed to update settings.");
    } finally {
      setIsSavingSettings(false);
    }
  };

  // Filtered Rewards
  const filteredRewards = rewards.filter((r) => {
    if (catalogFilter !== "ALL" && r.status !== catalogFilter) return false;
    if (catalogSearch.trim()) {
      const q = catalogSearch.toLowerCase();
      return (
        r.name.toLowerCase().includes(q) ||
        (r.description && r.description.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const pendingCount = redemptions.filter((r) => r.status === "PENDING_FULFILLMENT").length;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2.5">
            <Gift className="w-5 h-5 text-amber-400" />
            <span>Rewards &amp; Loyalty Program</span>
          </h1>
          <p className="text-xs text-stone-600 dark:text-stone-400 mt-1">
            Manage rewards catalog, student redemptions queue, and referral point rules.
          </p>
        </div>

        {activeTab === "catalog" && canCreateCatalog && (
          <button
            onClick={openCreateModal}
            className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white rounded-xl text-xs font-semibold flex items-center gap-2 shadow-lg shadow-violet-600/20 transition-all cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Reward</span>
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b dark:border-[#272732] border-stone-200 pb-3">
        <button
          onClick={() => setActiveTab("catalog")}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === "catalog"
              ? "bg-amber-500/10 text-amber-300 border border-amber-500/30"
              : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#12121a] hover:bg-stone-200/60"
          }`}
        >
          <Gift className="w-4 h-4" />
          <span>Reward Catalog</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300">
            {rewards.filter((r) => r.status === "ACTIVE").length}
          </span>
        </button>

        <button
          onClick={() => {
            setActiveTab("redemptions");
            loadRedemptions(redemptionFilter);
          }}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === "redemptions"
              ? "bg-amber-500/10 text-amber-300 border border-amber-500/30"
              : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#12121a] hover:bg-stone-200/60"
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>Redemptions Queue</span>
          {pendingCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
              {pendingCount}
            </span>
          )}
        </button>

        <button
          onClick={() => {
            setActiveTab("settings");
            loadSettings();
          }}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === "settings"
              ? "bg-amber-500/10 text-amber-300 border border-amber-500/30"
              : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#12121a] hover:bg-stone-200/60"
          }`}
        >
          <Settings className="w-4 h-4" />
          <span>Loyalty &amp; Referral Settings</span>
        </button>
      </div>

      {/* TAB 1: REWARD CATALOG */}
      {activeTab === "catalog" && (
        <div className="space-y-4">
          {/* Filters & Search */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              {["ACTIVE", "PAUSED", "ARCHIVED", "ALL"].map((st) => (
                <button
                  key={st}
                  onClick={() => setCatalogFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    catalogFilter === st
                      ? "dark:bg-[#181824] bg-stone-100 text-stone-900 dark:text-stone-100 border dark:border-[#272732] border-stone-300"
                      : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#12121a] hover:bg-stone-200/60"
                  }`}
                >
                  {st === "ALL" ? "All Rewards" : st.charAt(0) + st.slice(1).toLowerCase()}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-stone-400 dark:text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Search rewards..."
                className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl pl-9 pr-3 py-1.5 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:text-stone-500 focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Catalog List */}
          {isLoadingCatalog ? (
            <div className="p-12 text-center text-xs text-stone-400 dark:text-stone-500 flex flex-col items-center justify-center gap-2">
              <RefreshCw className="w-5 h-5 text-amber-400 animate-spin" />
              <span>Loading rewards catalog...</span>
            </div>
          ) : filteredRewards.length === 0 ? (
            <div className="p-12 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 text-center space-y-2">
              <Gift className="w-8 h-8 text-zinc-600 mx-auto" />
              <h4 className="text-sm font-semibold text-stone-700 dark:text-stone-300">No rewards found</h4>
              <p className="text-xs text-stone-400 dark:text-stone-500">
                {catalogSearch ? "No rewards match your search query." : "No rewards in this filter view."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredRewards.map((reward) => {
                const isAuto = reward.fulfillmentType === "AUTOMATIC";
                return (
                  <div
                    key={reward.id}
                    className="p-5 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 hover:dark:border-[#272732] hover:border-stone-300 transition-all flex flex-col justify-between space-y-4 shadow-xl"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">{reward.name}</h3>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                reward.status === "ACTIVE"
                                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                                  : reward.status === "PAUSED"
                                  ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                                  : "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400 dark:border-[#272732] border-stone-300"
                              }`}
                            >
                              {reward.status}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-medium border ${
                                isAuto
                                  ? "bg-violet-500/10 text-violet-300 border-violet-500/30"
                                  : "bg-sky-500/10 text-sky-300 border-sky-500/30"
                              }`}
                            >
                              {isAuto ? "⚡ Auto-Fulfill" : "📋 Manual Fulfill"}
                            </span>
                          </div>
                          {reward.description && (
                            <p className="text-xs text-stone-600 dark:text-stone-400 mt-1 leading-relaxed">
                              {reward.description}
                            </p>
                          )}
                        </div>

                        <div className="px-2.5 py-1 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs font-mono font-bold shrink-0">
                          {reward.costPoints} pts
                        </div>
                      </div>

                      {/* Benefit details */}
                      <div className="grid grid-cols-2 gap-2 p-2.5 dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 rounded-xl text-[11px] text-stone-500 dark:text-stone-400 font-mono">
                        <div>
                          <span className="text-stone-400 dark:text-stone-500 block text-[10px] uppercase">Reward Type</span>
                          <span className="text-stone-800 dark:text-stone-200">{reward.rewardType}</span>
                        </div>
                        <div>
                          <span className="text-stone-400 dark:text-stone-500 block text-[10px] uppercase">Redemptions</span>
                          <span className="text-stone-800 dark:text-stone-200">
                            {reward.redemptionCount}
                            {reward.maxRedemptions ? ` / ${reward.maxRedemptions}` : ""}
                          </span>
                        </div>
                        {reward.rewardType === "FREE_SUBSCRIPTION" && (
                          <>
                            <div>
                              <span className="text-stone-400 dark:text-stone-500 block text-[10px] uppercase">Duration</span>
                              <span className="text-stone-800 dark:text-stone-200">{reward.durationDays || 45} Days</span>
                            </div>
                            <div>
                              <span className="text-stone-400 dark:text-stone-500 block text-[10px] uppercase">Allowance</span>
                              <span className="text-stone-800 dark:text-stone-200">{reward.courseAllowance || 3} Courses</span>
                            </div>
                          </>
                        )}
                      </div>

                      {reward.instructions && (
                        <div className="text-[11px] text-stone-500 dark:text-stone-400 dark:bg-[#181824] bg-stone-50/40 p-2 rounded-lg border dark:border-[#272732] border-stone-200">
                          <span className="text-stone-400 dark:text-stone-500 block text-[10px] uppercase font-semibold">Fulfillment Notes</span>
                          <span>{reward.instructions}</span>
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center justify-between pt-3 border-t dark:border-[#272732] border-stone-200 gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={!canEditCatalog}
                          onClick={() => handleReorder(reward, "up")}
                          className="p-1 text-stone-400 dark:text-stone-500 hover:text-stone-800 dark:text-stone-200 rounded hover:dark:bg-[#181824] hover:bg-stone-100 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                          title={!canEditCatalog ? "Reordering restricted (commerce.loyalty.catalog.edit required)" : "Move up"}
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!canEditCatalog}
                          onClick={() => handleReorder(reward, "down")}
                          className="p-1 text-stone-400 dark:text-stone-500 hover:text-stone-800 dark:text-stone-200 rounded hover:dark:bg-[#181824] hover:bg-stone-100 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                          title={!canEditCatalog ? "Reordering restricted (commerce.loyalty.catalog.edit required)" : "Move down"}
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-[10px] font-mono text-stone-400 dark:text-stone-500 ml-1">
                          Order: {reward.displayOrder}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {reward.status !== "ARCHIVED" && (
                          <button
                            type="button"
                            disabled={!canEditCatalog}
                            onClick={() => handleTogglePause(reward)}
                            title={!canEditCatalog ? "Status change restricted (commerce.loyalty.catalog.edit required)" : undefined}
                            className="px-2.5 py-1 text-xs font-medium rounded-lg border dark:border-[#272732] border-stone-300 text-stone-700 dark:text-stone-300 hover:dark:bg-[#181824] hover:bg-stone-100 transition-colors flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            {reward.status === "ACTIVE" ? (
                              <>
                                <Pause className="w-3 h-3 text-amber-400" />
                                <span>Pause</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-3 h-3 text-emerald-400" />
                                <span>Activate</span>
                              </>
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={!canEditCatalog}
                          onClick={() => openEditModal(reward)}
                          title={!canEditCatalog ? "Editing restricted (commerce.loyalty.catalog.edit required)" : undefined}
                          className="px-2.5 py-1 text-xs font-medium rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 transition-colors flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Edit2 className="w-3 h-3 text-violet-400" />
                          <span>Edit</span>
                        </button>

                        {reward.status !== "ARCHIVED" && (
                          <button
                            type="button"
                            disabled={!canDeleteCatalog}
                            onClick={() => handleArchive(reward)}
                            className="p-1.5 text-stone-400 dark:text-stone-500 hover:text-rose-400 rounded-lg hover:bg-rose-500/10 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                            title={!canDeleteCatalog ? "Archiving restricted (commerce.loyalty.catalog.delete required)" : "Archive Reward"}
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: REDEMPTIONS QUEUE */}
      {activeTab === "redemptions" && (
        <div className="space-y-4">
          {/* Status Filters */}
          <div className="flex items-center gap-2">
            {[
              { id: "PENDING_FULFILLMENT", label: "Pending Fulfillment" },
              { id: "FULFILLED", label: "Fulfilled" },
              { id: "CANCELLED", label: "Cancelled" },
              { id: "ALL", label: "All Redemptions" },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => {
                  setRedemptionFilter(f.id);
                  loadRedemptions(f.id);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  redemptionFilter === f.id
                    ? "dark:bg-[#181824] bg-stone-100 text-stone-900 dark:text-stone-100 border dark:border-[#272732] border-stone-300"
                    : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#12121a] hover:bg-stone-200/60"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {isLoadingRedemptions ? (
            <div className="p-12 text-center text-xs text-stone-400 dark:text-stone-500 flex flex-col items-center justify-center gap-2">
              <RefreshCw className="w-5 h-5 text-amber-400 animate-spin" />
              <span>Loading redemptions queue...</span>
            </div>
          ) : redemptions.length === 0 ? (
            <div className="p-12 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500/40 mx-auto" />
              <h4 className="text-sm font-semibold text-stone-700 dark:text-stone-300">Queue is clean</h4>
              <p className="text-xs text-stone-400 dark:text-stone-500">
                No redemptions found in this status category.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {redemptions.map((redemption) => {
                const isPending = redemption.status === "PENDING_FULFILLMENT";
                const isFulfilled = redemption.status === "FULFILLED";
                const isCancelled = redemption.status === "CANCELLED";

                return (
                  <div
                    key={redemption.id}
                    className="p-4 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:dark:border-[#272732] hover:border-stone-300 transition-colors"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-stone-900 dark:text-stone-100">
                          {redemption.rewardNameSnapshot}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            isPending
                              ? "bg-amber-500/10 text-amber-300 border-amber-500/30 animate-pulse"
                              : isFulfilled
                              ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                              : "bg-rose-500/10 text-rose-300 border-rose-500/30"
                          }`}
                        >
                          {redemption.status}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300">
                          {redemption.pointsSpent} pts spent
                        </span>
                      </div>

                      <div className="flex items-center gap-3 text-xs text-stone-500 dark:text-stone-400">
                        <span>Student: <strong className="text-stone-800 dark:text-stone-200">{redemption.user.name || "Student"}</strong> ({redemption.user.email})</span>
                        <span>•</span>
                        <span className="text-stone-400 dark:text-stone-500 font-mono text-[11px]">
                          {new Date(redemption.createdAt).toLocaleString()}
                        </span>
                      </div>

                      {redemption.reward.instructions && (
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 dark:bg-[#181824] bg-stone-100 p-2 rounded border dark:border-[#272732] border-stone-200">
                          <strong className="text-stone-700 dark:text-stone-300">Instructions:</strong> {redemption.reward.instructions}
                        </p>
                      )}

                      {redemption.adminNotes && (
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 dark:bg-[#181824] bg-stone-50/40 p-1.5 rounded">
                          <strong className="text-stone-700 dark:text-stone-300">Admin Note:</strong> {redemption.adminNotes}
                        </p>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 shrink-0">
                      {isPending && (
                        <>
                          {canFulfillRedemptions && (
                            <button
                              type="button"
                              onClick={() => openActionModal(redemption, "FULFILL")}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20 transition-all flex items-center gap-1.5 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Mark Fulfilled</span>
                            </button>
                          )}

                          {canRejectRedemptions && (
                            <button
                              type="button"
                              onClick={() => openActionModal(redemption, "CANCEL_AND_REFUND")}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 transition-all flex items-center gap-1.5 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Cancel &amp; Refund</span>
                            </button>
                          )}
                        </>
                      )}

                      {isFulfilled && (
                        <div className="text-[11px] text-emerald-400 font-mono flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Fulfilled {redemption.fulfilledAt ? new Date(redemption.fulfilledAt).toLocaleDateString() : ""}</span>
                        </div>
                      )}

                      {isCancelled && (
                        <div className="text-[11px] text-rose-400 font-mono flex items-center gap-1">
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Cancelled &amp; Refunded</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: LOYALTY & REFERRAL SETTINGS */}
      {activeTab === "settings" && (
        <div className="max-w-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-2xl p-6 shadow-xl space-y-6">
          <div className="flex items-center gap-3 pb-4 border-b dark:border-[#272732] border-stone-200">
            <div className="w-10 h-10 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-400">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">Referral Program Rules</h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Configure points awarded to referrers when new students subscribe.
              </p>
            </div>
          </div>

          {isLoadingSettings ? (
            <div className="p-8 text-center text-xs text-stone-400 dark:text-stone-500 flex flex-col items-center justify-center gap-2">
              <RefreshCw className="w-5 h-5 text-amber-400 animate-spin" />
              <span>Loading settings...</span>
            </div>
          ) : (
            <form onSubmit={handleSaveSettings} className="space-y-5">
              {/* Program Enabled Switch */}
              <div className="flex items-center justify-between p-4 rounded-xl dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200">
                <div className="space-y-0.5">
                  <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">Referral Program Status</span>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    When enabled, students can invite friends and earn loyalty points upon qualified subscriptions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRefProgramEnabled(!refProgramEnabled)}
                  className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer ${
                    refProgramEnabled ? "bg-emerald-600" : "dark:bg-[#181824] bg-stone-100"
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                      refProgramEnabled ? "translate-x-7" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>

              {/* Points Per Qualified Referral */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Points Awarded Per Qualified Referral
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    value={pointsPerReferral}
                    onChange={(e) => setPointsPerReferral(Math.max(0, parseInt(e.target.value) || 0))}
                    required
                    className="w-32 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs font-mono text-stone-900 dark:text-stone-100 focus:border-amber-500 focus:outline-none"
                  />
                  <span className="text-xs text-stone-500 dark:text-stone-400">Points (Default: 50 pts)</span>
                </div>
                <p className="text-[11px] text-stone-400 dark:text-stone-500">
                  With 50 pts per referral, 5 successful referrals (250 pts) earns a Free 45-Day Subscription.
                </p>
              </div>

              {/* Qualification Rule Info */}
              <div className="p-3 rounded-xl bg-violet-950/20 border border-violet-800/30 text-xs text-violet-300 space-y-1">
                <strong className="font-semibold text-violet-200">Qualification Logic:</strong>
                <p className="text-[11px] leading-relaxed text-stone-500 dark:text-stone-400">
                  Referral qualifications are granted exclusively when the referred student purchases or activates an eligible platform subscription. Individual course enrollments never trigger referral points.
                </p>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSavingSettings || !canManageSettings}
                  title={!canManageSettings ? "Settings editing restricted (commerce.loyalty.settings.manage required)" : undefined}
                  className="px-5 py-2.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center gap-2 shadow-lg shadow-violet-600/20 transition-all cursor-pointer disabled:cursor-not-allowed"
                >
                  {isSavingSettings ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>{isSavingSettings ? "Saving..." : "Save Settings"}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* CREATE / EDIT REWARD MODAL */}
      <Modal
        isOpen={isRewardModalOpen}
        onClose={() => setIsRewardModalOpen(false)}
        title={editingReward ? "Edit Reward" : "Create New Reward"}
      >
        <form onSubmit={handleSaveReward} className="space-y-4">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">Reward Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Free 45-Day Subscription or Discord VIP Role"
              required
              className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Brief summary shown to students in their account reward catalog..."
              className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:border-amber-500 focus:outline-none resize-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">Cost (Points)</label>
              <input
                type="number"
                min={1}
                value={costPoints}
                onChange={(e) => setCostPoints(Math.max(1, parseInt(e.target.value) || 0))}
                required
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs font-mono text-stone-900 dark:text-stone-100 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">Reward Type</label>
              <select
                value={rewardType}
                onChange={(e) => {
                  const val = e.target.value as any;
                  setRewardType(val);
                  if (val === "FREE_SUBSCRIPTION") {
                    setFulfillmentType("AUTOMATIC");
                  } else {
                    setFulfillmentType("MANUAL");
                  }
                }}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:border-amber-500 focus:outline-none"
              >
                <option value="FREE_SUBSCRIPTION">Free Subscription (Auto)</option>
                <option value="CUSTOM">Custom / Manual (Discord, Swag, etc.)</option>
              </select>
            </div>
          </div>

          {rewardType === "FREE_SUBSCRIPTION" ? (
            <div className="grid grid-cols-2 gap-3 p-3 dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 rounded-xl">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400">Duration (Days)</label>
                <input
                  type="number"
                  min={1}
                  value={durationDays}
                  onChange={(e) => setDurationDays(Math.max(1, parseInt(e.target.value) || 45))}
                  className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg px-2.5 py-1.5 text-xs text-stone-900 dark:text-stone-100 font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400">Course Allowance</label>
                <input
                  type="number"
                  min={1}
                  value={courseAllowance}
                  onChange={(e) => setCourseAllowance(Math.max(1, parseInt(e.target.value) || 3))}
                  className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg px-2.5 py-1.5 text-xs text-stone-900 dark:text-stone-100 font-mono"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">Fulfillment Instructions / Notes</label>
              <textarea
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                rows={2}
                placeholder="Instructions for administrator on fulfilling this reward (e.g. invite to Discord channel)..."
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:border-amber-500 focus:outline-none resize-none"
              />
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">Display Order</label>
              <input
                type="number"
                value={displayOrder}
                onChange={(e) => setDisplayOrder(parseInt(e.target.value) || 0)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">Max Redemptions</label>
              <input
                type="number"
                placeholder="Unlimited"
                value={maxRedemptions}
                onChange={(e) => setMaxRedemptions(e.target.value)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">Status</label>
              <select
                value={rewardStatus}
                onChange={(e) => setRewardStatus(e.target.value as any)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100"
              >
                <option value="ACTIVE">Active</option>
                <option value="PAUSED">Paused</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t dark:border-[#272732] border-stone-200">
            <button
              type="button"
              onClick={() => setIsRewardModalOpen(false)}
              className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl text-xs font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmittingReward}
              className="px-5 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-all shadow-md shadow-violet-600/20"
            >
              {isSubmittingReward ? "Saving..." : editingReward ? "Update Reward" : "Create Reward"}
            </button>
          </div>
        </form>
      </Modal>

      {/* ACTION MODAL FOR REDEMPTION (FULFILL OR CANCEL) */}
      <Modal
        isOpen={isActionModalOpen}
        onClose={() => setIsActionModalOpen(false)}
        title={actionType === "FULFILL" ? "Mark Redemption as Fulfilled" : "Cancel & Refund Redemption"}
      >
        <form onSubmit={handleExecuteRedemptionAction} className="space-y-4">
          <div className="p-3 rounded-xl dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 space-y-1 text-xs text-stone-700 dark:text-stone-300">
            <div>
              <span className="text-stone-400 dark:text-stone-500">Reward:</span>{" "}
              <strong>{selectedRedemption?.rewardNameSnapshot}</strong>
            </div>
            <div>
              <span className="text-stone-400 dark:text-stone-500">Student:</span>{" "}
              {selectedRedemption?.user.name} ({selectedRedemption?.user.email})
            </div>
            <div>
              <span className="text-stone-400 dark:text-stone-500">Points Spent:</span>{" "}
              <strong className="text-amber-300">{selectedRedemption?.pointsSpent} pts</strong>
            </div>
          </div>

          {actionType === "CANCEL_AND_REFUND" && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>
                Cancelling will automatically refund <strong>{selectedRedemption?.pointsSpent} points</strong> back to the student&apos;s account via a recorded ledger reversal transaction.
              </span>
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
              Admin Notes (Optional)
            </label>
            <textarea
              value={adminNotes}
              onChange={(e) => setAdminNotes(e.target.value)}
              rows={2}
              placeholder={actionType === "FULFILL" ? "e.g. Assigned Discord VIP role..." : "Reason for cancellation..."}
              className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 focus:border-amber-500 focus:outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t dark:border-[#272732] border-stone-200">
            <button
              type="button"
              onClick={() => setIsActionModalOpen(false)}
              className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl text-xs font-medium transition-colors"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={isProcessingAction}
              className={`px-5 py-2 text-white rounded-xl text-xs font-semibold transition-all shadow-md ${
                actionType === "FULFILL"
                  ? "bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/20"
                  : "bg-rose-600 hover:bg-rose-500 shadow-rose-600/20"
              }`}
            >
              {isProcessingAction
                ? "Processing..."
                : actionType === "FULFILL"
                ? "Confirm Fulfillment"
                : "Confirm Refund"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
