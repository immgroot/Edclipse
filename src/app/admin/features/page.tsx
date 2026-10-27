"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Sliders,
  Power,
  X,
  Search,
  BookOpen,
  UserCheck,
  CreditCard,
  LifeBuoy,
  Archive,
  Info,
} from "lucide-react";
import { invalidateSiteSettingsCache } from "@/hooks/useSiteSettings";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";

interface Feature {
  id: string;
  key: string;
  name: string;
  description: string | null;
  category: string;
  globalEnabled: boolean;
  killSwitchActive: boolean;
  killReason: string | null;
  betaAccessOnly: boolean;
}

type FeatureCategoryKey =
  | "ALL"
  | "LEARNING_CONTENT"
  | "MEMBERSHIP_ACCESS"
  | "COMMERCE_WALLET"
  | "SUPPORT_COMMUNITY"
  | "RETIRED_LEGACY";

interface CategoryDefinition {
  key: FeatureCategoryKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  keys: string[];
}

const CATEGORY_DEFINITIONS: CategoryDefinition[] = [
  {
    key: "LEARNING_CONTENT",
    label: "Learning & Content",
    icon: BookOpen,
    description: "Course delivery engines, student notes, bookmarks, and CDN video playback modules.",
    keys: ["feature.bunny_stream", "feature.custom_player", "feature.notes", "feature.bookmarks"],
  },
  {
    key: "MEMBERSHIP_ACCESS",
    label: "Membership & Access",
    icon: UserCheck,
    description: "Subscription tiers, trial durations, direct course enrollments, and authentication security.",
    keys: ["feature.subscriptions", "feature.free_trial", "feature.individual_purchase", "feature.student_mfa"],
  },
  {
    key: "COMMERCE_WALLET",
    label: "Commerce & Wallet",
    icon: CreditCard,
    description: "Internal ledger accounting, manual top-up receipts, rewards catalog, and student affiliate links.",
    keys: ["feature.wallet", "feature.wallet_topup", "feature.rewards", "feature.referrals"],
  },
  {
    key: "SUPPORT_COMMUNITY",
    label: "Support & Community",
    icon: LifeBuoy,
    description: "Student ticket conversations, inquiries, and public support notifications.",
    keys: ["feature.support", "feature.contact_form"],
  },
  {
    key: "RETIRED_LEGACY",
    label: "System / Retired Legacy",
    icon: Archive,
    description: "Permanently deprecated systems. Bunny Stream is now the sole course-video provider.",
    keys: ["feature.google_player"],
  },
];

function isRetiredFeature(f: Feature): boolean {
  return f.key === "feature.google_player" || f.key.toLowerCase().includes("google");
}

function resolveFeatureCategory(f: Feature): FeatureCategoryKey {
  if (isRetiredFeature(f)) return "RETIRED_LEGACY";

  for (const cat of CATEGORY_DEFINITIONS) {
    if (cat.key !== "RETIRED_LEGACY" && cat.keys.includes(f.key)) {
      return cat.key;
    }
  }

  // Fallbacks by feature.category or key prefix
  const rawCat = (f.category || "").toUpperCase();
  if (rawCat.includes("LEARN") || rawCat.includes("CONTENT") || rawCat.includes("PLAYER")) return "LEARNING_CONTENT";
  if (rawCat.includes("MEMBER") || rawCat.includes("AUTH") || rawCat.includes("ACCESS")) return "MEMBERSHIP_ACCESS";
  if (rawCat.includes("WALLET") || rawCat.includes("COMMERCE") || rawCat.includes("PAY")) return "COMMERCE_WALLET";
  if (rawCat.includes("SUPPORT") || rawCat.includes("TICKET")) return "SUPPORT_COMMUNITY";

  return "LEARNING_CONTENT";
}

export default function FeaturesAdminPage() {
  const { hasPermission } = useAdminPermissions();
  const canToggleFeature = hasPermission("system.features.toggle");
  const canKillSwitch = hasPermission("system.features.kill_switch");
  const canManageCanary = hasPermission("system.features.canary_cohorts.manage");

  const [features, setFeatures] = useState<Feature[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Search & Filters
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<FeatureCategoryKey>("ALL");
  type StatusFilter = "ALL" | "ACTIVE" | "KILLED" | "RETIRED";
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");

  // Kill Switch Modal
  const [killModalFeature, setKillModalFeature] = useState<Feature | null>(null);
  const [killReason, setKillReason] = useState("");
  const [submittingKill, setSubmittingKill] = useState(false);

  const fetchFeatures = async () => {
    try {
      const res = await fetch("/api/admin/features");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load features");
      setFeatures(data.features || []);
      invalidateSiteSettingsCache();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFeatures();
  }, []);

  const handleToggleGlobal = async (key: string, currentVal: boolean) => {
    if (!canToggleFeature) {
      alert("You lack permission to toggle features (system.features.toggle required).");
      return;
    }

    if (key === "feature.google_player") {
      alert("Google Drive Player is permanently retired and cannot be re-activated. Edclipse exclusively uses Bunny Stream CDN.");
      return;
    }

    // High impact confirmation before disabling
    if (currentVal) {
      const isHighImpact = ["feature.bunny_stream", "feature.subscriptions", "feature.wallet"].includes(key);
      const friendlyName = key.replace("feature.", "").replace(/_/g, " ");
      const confirmPrompt = isHighImpact
        ? `HIGH-IMPACT ACTION: Are you sure you want to disable ${friendlyName.toUpperCase()}? This will immediately suspend student access to this core service. Existing database records will remain safely preserved.`
        : `Are you sure you want to disable ${friendlyName}? Student UI and operations will be paused. Existing data will remain preserved.`;
      if (!confirm(confirmPrompt)) return;
    }

    try {
      const res = await fetch("/api/admin/features", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SET_GLOBAL",
          key,
          enabled: !currentVal,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSuccessMsg(data.message);
      invalidateSiteSettingsCache();
      fetchFeatures();
    } catch (err: any) {
      alert(err.message || "Failed to update global state");
    }
  };

  const handleConfirmKillSwitch = async () => {
    if (!killModalFeature) return;
    if (!canKillSwitch) {
      alert("You lack permission to trip or disengage kill switches (system.features.kill_switch required).");
      return;
    }
    setSubmittingKill(true);
    try {
      const isCurrentlyKilled = killModalFeature.killSwitchActive;
      const res = await fetch("/api/admin/features", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "KILL_SWITCH",
          key: killModalFeature.key,
          killActive: !isCurrentlyKilled,
          reason: killReason || "Triggered manually via Admin Control Console",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setKillModalFeature(null);
      setKillReason("");
      setSuccessMsg(data.message);
      invalidateSiteSettingsCache();
      fetchFeatures();
    } catch (err: any) {
      alert(err.message || "Failed to update kill switch");
    } finally {
      setSubmittingKill(false);
    }
  };

  // Group and filter features
  const stats = useMemo(() => {
    const total = features.length;
    const active = features.filter((f) => f.globalEnabled && !f.killSwitchActive && !isRetiredFeature(f)).length;
    const killed = features.filter((f) => f.killSwitchActive).length;
    const retired = features.filter((f) => isRetiredFeature(f)).length;
    return { total, active, killed, retired };
  }, [features]);

  const filteredFeatures = useMemo(() => {
    const query = search.trim().toLowerCase();
    return features.filter((f) => {
      const matchesSearch =
        !query ||
        f.name.toLowerCase().includes(query) ||
        f.key.toLowerCase().includes(query) ||
        (f.description && f.description.toLowerCase().includes(query));

      if (!matchesSearch) return false;
      if (activeTab !== "ALL" && resolveFeatureCategory(f) !== activeTab) return false;

      if (statusFilter === "ACTIVE") {
        if (!f.globalEnabled || f.killSwitchActive || isRetiredFeature(f)) return false;
      } else if (statusFilter === "KILLED") {
        if (!f.killSwitchActive) return false;
      } else if (statusFilter === "RETIRED") {
        if (!isRetiredFeature(f)) return false;
      }

      return true;
    });
  }, [features, search, activeTab, statusFilter]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 dark:text-stone-100 tracking-tight flex items-center gap-2.5">
            <Sliders className="w-7 h-7 text-violet-400" />
            Feature Controls & Circuit Breakers
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">
            Authoritative runtime toggles categorized by functional domain with emergency kill switch isolation.
          </p>
        </div>

        <button
          onClick={fetchFeatures}
          className="flex items-center gap-2 px-3.5 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 rounded-xl text-xs font-semibold transition-colors border dark:border-[#272732] border-stone-300/60 shadow-xs cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-violet-400" : ""}`} />
          <span>Reload Flags</span>
        </button>
      </div>

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xs">
          <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400 uppercase tracking-wider block">
            Total Features
          </span>
          <p className="text-2xl font-bold text-stone-900 dark:text-stone-100 mt-1">{stats.total}</p>
        </div>

        <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xs">
          <span className="text-[11px] font-medium text-emerald-400 uppercase tracking-wider block">
            Active Features
          </span>
          <p className="text-2xl font-bold text-emerald-400 mt-1">{stats.active}</p>
        </div>

        <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xs">
          <span className="text-[11px] font-medium text-rose-400 uppercase tracking-wider block">
            Circuit Tripped
          </span>
          <p className="text-2xl font-bold text-rose-400 mt-1">{stats.killed}</p>
        </div>

        <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 shadow-xs">
          <span className="text-[11px] font-medium text-amber-400 uppercase tracking-wider block">
            Retired Legacy
          </span>
          <p className="text-2xl font-bold text-amber-400 mt-1">{stats.retired}</p>
        </div>
      </div>

      {/* Notifications */}
      {error && (
        <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-800/50 flex items-center justify-between text-rose-300 text-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-800/50 flex items-center justify-between text-emerald-300 text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 2-ROW UNCRAMPED TOOLBAR */}
      <div className="space-y-3 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 p-3.5 rounded-2xl">
        {/* ROW 1: Category Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <button
            onClick={() => setActiveTab("ALL")}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
              activeTab === "ALL"
                ? "bg-violet-600 text-white shadow-md shadow-violet-600/30"
                : "dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 border dark:border-[#272732] border-stone-200"
            }`}
          >
            All Categories ({features.length})
          </button>

          {CATEGORY_DEFINITIONS.map((cat) => {
            const Icon = cat.icon;
            const count = features.filter((f) => resolveFeatureCategory(f) === cat.key).length;
            const isActive = activeTab === cat.key;

            return (
              <button
                key={cat.key}
                onClick={() => setActiveTab(cat.key)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? "bg-violet-600 text-white shadow-md shadow-violet-600/30"
                    : "dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 border dark:border-[#272732] border-stone-200"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{cat.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                    isActive ? "bg-white/20 text-white" : "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* ROW 2: Search Input (Left) + Status Filter (Right) */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1 border-t dark:border-[#272732] border-stone-200">
          {/* Search Box */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 dark:text-stone-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search features by name, key, or description..."
              className="w-full pl-10 pr-9 py-2 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-900 dark:text-stone-100 text-xs focus:outline-none focus:border-violet-500 placeholder-zinc-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 rounded cursor-pointer transition-colors"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Status Filter Buttons */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="text-[11px] text-stone-500 dark:text-stone-400 font-medium mr-1 hidden md:inline">Status:</span>
            {[
              { id: "ALL", label: "All Statuses", count: stats.total },
              { id: "ACTIVE", label: "Active", count: stats.active, color: "text-emerald-400" },
              { id: "KILLED", label: "Circuit Tripped", count: stats.killed, color: "text-rose-400" },
              { id: "RETIRED", label: "Retired", count: stats.retired, color: "text-amber-400" },
            ].map((st) => (
              <button
                key={st.id}
                onClick={() => setStatusFilter(st.id as any)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  statusFilter === st.id
                    ? "dark:bg-[#181824] bg-stone-100 text-stone-900 dark:text-stone-100 border dark:border-[#272732] border-stone-300 font-semibold"
                    : "dark:bg-[#181824] bg-stone-100 hover:dark:bg-[#12121a] hover:bg-stone-200/60 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 border dark:border-[#272732] border-stone-200"
                }`}
              >
                <span className={statusFilter === st.id && st.color ? st.color : ""}>{st.label}</span>
                <span className="ml-1 text-[10px] font-mono text-stone-400 dark:text-stone-500">({st.count})</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Categorized Sections */}
      {loading ? (
        <div className="py-16 text-center text-xs text-stone-400 dark:text-stone-500 flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin text-violet-500" />
          <span>Loading feature definitions...</span>
        </div>
      ) : filteredFeatures.length === 0 ? (
        <div className="py-16 text-center text-xs text-stone-400 dark:text-stone-500 bg-white dark:bg-[#12121a] bg-white rounded-2xl border border-stone-200 dark:border-[#272732] border-stone-200">
          No features matched your search criteria or category filter.
        </div>
      ) : (
        <div className="space-y-8">
          {CATEGORY_DEFINITIONS.filter(
            (cat) => activeTab === "ALL" || activeTab === cat.key
          ).map((cat) => {
            const sectionFeatures = filteredFeatures.filter(
              (f) => resolveFeatureCategory(f) === cat.key
            );
            if (sectionFeatures.length === 0) return null;

            const Icon = cat.icon;

            return (
              <section
                key={cat.key}
                className="rounded-3xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 p-5 sm:p-6 shadow-xs space-y-5"
              >
                {/* Section Header */}
                <div className="flex items-start justify-between border-b dark:border-[#272732] border-stone-200 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-violet-950/50 border border-violet-600/30 flex items-center justify-center text-violet-400">
                        <Icon className="w-4 h-4" />
                      </div>
                      <h2 className="text-base font-bold text-stone-900 dark:text-stone-100 tracking-tight">
                        {cat.label}
                      </h2>
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 max-w-2xl leading-relaxed">
                      {cat.description}
                    </p>
                  </div>
                </div>

                {/* Bunny Stream Exclusivity Banner for Retired Legacy Section */}
                {cat.key === "RETIRED_LEGACY" && (
                  <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-200 text-xs flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <span className="font-bold block text-xs uppercase tracking-wider text-amber-300">
                        Bunny Stream CDN Exclusivity Active
                      </span>
                      <p className="text-stone-700 dark:text-stone-300 leading-relaxed text-[11px]">
                        Edclipse routes 100% of course video traffic exclusively through Bunny Stream CDN. Legacy Google Drive video streaming is permanently retired, disabled, and locked against reactivation to ensure low-latency, tamper-resistant HLS delivery across all devices.
                      </p>
                    </div>
                  </div>
                )}

                {/* Section Feature Grid: 1 col on mobile, 2 on tablet, 3 on desktop */}
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {sectionFeatures.map((f) => {
                    const isKilled = f.killSwitchActive;
                    const isRetired = isRetiredFeature(f);

                    return (
                      <div
                        key={f.id}
                        className={`p-5 rounded-2xl border transition-all flex flex-col justify-between ${
                          isRetired
                            ? "dark:bg-[#12121a] bg-white border-amber-900/30 opacity-85"
                            : isKilled
                            ? "bg-rose-950/20 border-rose-900/60 shadow-lg shadow-rose-950/20"
                            : f.globalEnabled
                            ? "dark:bg-[#12121a] bg-white dark:border-[#272732] border-stone-200 shadow-xs"
                            : "dark:bg-[#181824] bg-stone-100 border-zinc-900 opacity-70"
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-3 mb-2.5">
                            <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400">
                              {f.category}
                            </span>

                            {isRetired ? (
                              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] font-bold uppercase tracking-wider">
                                LOCKED & RETIRED
                              </span>
                            ) : isKilled ? (
                              <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold uppercase tracking-wider animate-pulse">
                                CIRCUIT KILLED
                              </span>
                            ) : f.globalEnabled ? (
                              <span className="px-2 py-0.5 rounded bg-emerald-950/40 text-emerald-300 border border-emerald-600/30 text-[10px] font-semibold">
                                ACTIVE
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400 border dark:border-[#272732] border-stone-300 text-[10px] font-semibold">
                                DISABLED
                              </span>
                            )}
                          </div>

                          <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 mb-1">{f.name}</h3>
                          <code className="text-[11px] text-violet-400 font-mono block mb-2">{f.key}</code>
                          <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed mb-4">
                            {isRetired
                              ? "Permanently retired. Edclipse now exclusively uses Bunny Stream CDN for video delivery."
                              : f.description || "No description provided."}
                          </p>

                          {isKilled && f.killReason && (
                            <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-800/60 text-[11px] text-rose-300 mb-4">
                              <strong>Kill Reason:</strong> {f.killReason}
                            </div>
                          )}

                          {isRetired && (
                            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-200 text-[11px] mb-4 flex items-center gap-1.5">
                              <Info className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                              <span>Google Drive cannot be re-activated. All video streaming is routed through Bunny Stream.</span>
                            </div>
                          )}
                        </div>

                        <div className="pt-4 border-t dark:border-[#272732] border-stone-200 space-y-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-stone-500 dark:text-stone-400">Global Status:</span>
                            {isRetired ? (
                              <span className="text-xs font-semibold text-stone-400 dark:text-stone-500 italic">
                                Non-Activatable
                              </span>
                            ) : (
                              <button
                                onClick={() => handleToggleGlobal(f.key, f.globalEnabled)}
                                disabled={isKilled || isRetired || !canToggleFeature}
                                title={!canToggleFeature ? "Feature toggle restricted (system.features.toggle required)" : undefined}
                                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                                  f.globalEnabled
                                    ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                                    : "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400 border dark:border-[#272732] border-stone-300/60"
                                } ${isKilled || isRetired || !canToggleFeature ? "opacity-40 cursor-not-allowed" : "cursor-pointer hover:opacity-90"}`}
                              >
                                {f.globalEnabled ? "ENABLED" : "DISABLED"}
                              </button>
                            )}
                          </div>

                          {!isRetired && (
                            <div className="flex items-center justify-between text-xs pt-1">
                              <span className="text-stone-500 dark:text-stone-400">Emergency Circuit:</span>
                              <button
                                onClick={() => {
                                  setKillModalFeature(f);
                                  setKillReason(f.killReason || "");
                                }}
                                disabled={!canKillSwitch}
                                title={!canKillSwitch ? "Kill switch restricted (system.features.kill_switch required)" : undefined}
                                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                                  !canKillSwitch
                                    ? "dark:bg-[#12121a] bg-stone-50 text-zinc-600 border dark:border-[#272732] border-stone-200 cursor-not-allowed opacity-40"
                                    : isKilled
                                    ? "bg-rose-600 hover:bg-rose-500 text-white shadow-xs cursor-pointer"
                                    : "dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-300/60 cursor-pointer"
                                }`}
                              >
                                <Power className="w-3.5 h-3.5" />
                                <span>{isKilled ? "Disengage Kill" : "Trip Kill Switch"}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* KILL SWITCH CONFIRMATION MODAL */}
      {killModalFeature && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-950/60 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  {killModalFeature.killSwitchActive ? "Disengage Kill Switch" : "Trigger Emergency Kill Switch"}
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Feature: <span className="text-rose-400 font-mono">{killModalFeature.key}</span>
                </p>
              </div>
            </div>

            <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
              {killModalFeature.killSwitchActive
                ? "Disengaging the emergency kill switch restores normal feature resolution and evaluation for this module."
                : "Engaging this circuit breaker immediately drops all student access to this feature globally across every device and endpoint regardless of subscription tier or beta overrides."}
            </p>

            {!killModalFeature.killSwitchActive && (
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
                  Reason for Incident / Audit Log
                </label>
                <input
                  type="text"
                  required
                  value={killReason}
                  onChange={(e) => setKillReason(e.target.value)}
                  placeholder="e.g. Upstream API outage or security concern"
                  className="w-full px-3 py-2 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-900 dark:text-stone-100 text-xs focus:outline-none focus:border-rose-500 placeholder-zinc-500"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setKillModalFeature(null)}
                className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingKill}
                onClick={handleConfirmKillSwitch}
                className={`px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-lg transition-colors flex items-center gap-1.5 cursor-pointer ${
                  killModalFeature.killSwitchActive
                    ? "bg-zinc-700 hover:bg-zinc-600"
                    : "bg-rose-600 hover:bg-rose-500 shadow-rose-950/40"
                }`}
              >
                {submittingKill && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {killModalFeature.killSwitchActive ? "Disengage Kill Switch" : "Confirm Emergency Kill"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
