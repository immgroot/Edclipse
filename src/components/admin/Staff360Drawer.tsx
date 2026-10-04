"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  X,
  Shield,
  User,
  Clock,
  KeyRound,
  Users,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Sliders,
  Calendar,
  Layers,
  Activity,
  Laptop,
  Flame,
  ArrowRight,
  RotateCcw,
  Check,
  Ban,
  Lock,
  UserX,
  AlertCircle,
  Info,
  Search,
} from "lucide-react";
import { PERMISSION_REGISTRY, OWNER_ONLY_PERMISSIONS } from "@/lib/permissions/registry";
import { FRIENDLY_PERMISSION_CATEGORIES } from "@/lib/permissions/friendly-sections";

interface Staff360DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  staffId: string | null;
  currentUserId: string | null;
  isSuperAdmin: boolean;
  onRefreshParent?: () => void;
}

export function Staff360Drawer({
  isOpen,
  onClose,
  staffId,
  currentUserId,
  isSuperAdmin,
  onRefreshParent,
}: Staff360DrawerProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<
    "overview" | "access" | "security" | "activity" | "danger"
  >("overview");
  const [permSearch, setPermSearch] = useState("");

  const [extendingGrantId, setExtendingGrantId] = useState<string | null>(null);
  const [togglingEligibility, setTogglingEligibility] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [updatingOverride, setUpdatingOverride] = useState<string | null>(null);

  // Safe Removal Modal State
  const [isRemoveModalOpen, setIsRemoveModalOpen] = useState(false);
  const [removalReason, setRemovalReason] = useState("Offboarding from staff operations");
  const [reassignTickets, setReassignTickets] = useState(true);
  const [isRemoving, setIsRemoving] = useState(false);

  // Suspend/Restore State
  const [isSuspending, setIsSuspending] = useState(false);

  const fetchStaff360 = async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/staff?staffId=${encodeURIComponent(id)}`);
      const result = await res.json();
      if (!res.ok) {
        throw new Error(result.error || "Failed to load staff 360 profile");
      }
      setData(result.staff360);
    } catch (err: any) {
      setError(err.message || "Failed to load profile");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && staffId) {
      fetchStaff360(staffId);
    } else {
      setData(null);
      setError(null);
      setActionSuccess(null);
      setIsRemoveModalOpen(false);
    }
  }, [isOpen, staffId]);

  if (!isOpen) return null;

  const handleExtendGrant = async (grantId: string) => {
    setExtendingGrantId(grantId);
    setActionSuccess(null);
    try {
      const res = await fetch("/api/admin/staff/temporary", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grantId,
          extendHours: 24,
          reason: "Supervisory 24h extension granted via Staff 360",
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || "Failed to extend temporary permission");
      setActionSuccess("Temporary permission extended by 24 hours (capped at 72h max).");
      if (staffId) fetchStaff360(staffId);
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setExtendingGrantId(null);
    }
  };

  const handleToggleBreakGlassEligibility = async () => {
    if (!data) return;
    setTogglingEligibility(true);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "TOGGLE_BREAK_GLASS_ELIGIBILITY",
          staffId: data.id,
          eligible: !data.isBreakGlassEligible,
          reason: `Super Admin toggled Emergency Access eligibility to ${!data.isBreakGlassEligible}`,
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || "Failed to update eligibility");
      setActionSuccess(`Emergency Access eligibility updated for ${data.name || data.email}.`);
      if (staffId) fetchStaff360(staffId);
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setTogglingEligibility(false);
    }
  };

  const handleOverrideChange = async (
    permissionKey: string,
    effect: "ALLOW" | "DENY" | "DEFAULT"
  ) => {
    if (!data) return;
    setUpdatingOverride(permissionKey);
    setActionSuccess(null);
    setError(null);
    try {
      const branchCeiling = new Set(data.branchCeiling || []);
      if (effect === "ALLOW" && !branchCeiling.has(permissionKey)) {
        throw new Error(
          `Cannot grant this permission because it is blocked by the ${data.staffBranch?.name || "Branch"} ceiling.`
        );
      }

      const res = await fetch("/api/admin/staff/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "USER_OVERRIDE",
          userId: data.id,
          permissionKey,
          effect,
          reason: `Individual override set to ${effect} via Staff 360`,
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || "Failed to update permission override");
      setActionSuccess(`Permission override for '${permissionKey}' updated to ${effect}.`);
      if (staffId) fetchStaff360(staffId);
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUpdatingOverride(null);
    }
  };

  const handleResetAllOverrides = async () => {
    if (!data) return;
    setActionSuccess(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/staff/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "RESET_ALL_OVERRIDES",
          userId: data.id,
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || "Failed to reset permission overrides");
      setActionSuccess("All individual permission overrides have been reset to role defaults.");
      if (staffId) fetchStaff360(staffId);
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleToggleSuspend = async () => {
    if (!data) return;
    setIsSuspending(true);
    setActionSuccess(null);
    setError(null);
    try {
      const isCurrentlySuspended = data.staffStatus === "SUSPENDED";
      const res = await fetch("/api/admin/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: isCurrentlySuspended ? "RESTORE" : "SUSPEND",
          staffId: data.id,
          reason: isCurrentlySuspended
            ? "Access restored via Staff 360"
            : "Temporarily suspended via Staff 360",
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || "Failed to change suspension status");
      setActionSuccess(
        isCurrentlySuspended ? "Staff access restored successfully." : "Staff access suspended."
      );
      if (staffId) fetchStaff360(staffId);
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSuspending(false);
    }
  };

  const handleExecuteSafeRemoval = async () => {
    if (!data) return;
    setIsRemoving(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/staff?userId=${encodeURIComponent(data.id)}&reason=${encodeURIComponent(
          removalReason
        )}`,
        { method: "DELETE" }
      );
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || "Failed to remove staff member");
      setIsRemoveModalOpen(false);
      onClose();
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsRemoving(false);
    }
  };

  // Pre-compute override map
  const overrideMap = useMemo(() => {
    const map = new Map<string, string>();
    if (data?.overrides) {
      data.overrides.forEach((o: any) => map.set(o.permission, o.effect));
    }
    return map;
  }, [data?.overrides]);

  const ceilingSet = useMemo(() => new Set<string>(data?.branchCeiling || []), [data?.branchCeiling]);
  const effectiveSet = useMemo(
    () => new Set<string>(data?.effectivePermissions || []),
    [data?.effectivePermissions]
  );

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/60 backdrop-blur-sm animate-fade-in flex justify-end">
      <div className="relative w-full max-w-2xl bg-zinc-950 border-l border-zinc-800 shadow-2xl flex flex-col h-full overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-zinc-800 bg-zinc-900/40 flex items-start justify-between">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-700 flex items-center justify-center font-bold text-white text-lg shadow-lg shadow-violet-950/40 border border-violet-400/30">
              {data?.name ? data.name[0].toUpperCase() : <User className="w-6 h-6" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white">{data?.name || "Staff Member"}</h3>
                {data?.role === "SUPER_ADMIN" && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    Owner
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400 font-mono mt-0.5">{data?.email}</p>
              <div className="flex items-center gap-2 mt-2">
                <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[11px] font-semibold border border-zinc-700">
                  {data?.staffBranch?.name || "No Branch Assigned"}
                </span>
                <span className="px-2 py-0.5 rounded bg-violet-950/60 text-violet-300 text-[11px] font-medium border border-violet-800/40">
                  {data?.staffRole?.name || data?.role}
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase ${
                    data?.staffStatus === "ACTIVE"
                      ? "bg-emerald-950 text-emerald-300 border border-emerald-800/50"
                      : data?.staffStatus === "SUSPENDED"
                      ? "bg-amber-950 text-amber-300 border border-amber-800/50"
                      : "bg-rose-950 text-rose-300 border border-rose-800/50"
                  }`}
                >
                  {data?.staffStatus || "ACTIVE"}
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action success alert */}
        {actionSuccess && (
          <div className="mx-6 mt-4 p-3 bg-emerald-950/40 border border-emerald-800/50 rounded-xl text-emerald-300 text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{actionSuccess}</span>
            </div>
            <button onClick={() => setActionSuccess(null)} className="text-emerald-400 hover:text-emerald-200">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Error alert */}
        {error && (
          <div className="mx-6 mt-4 p-3 bg-rose-950/40 border border-rose-800/50 rounded-xl text-rose-300 text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
            <button onClick={() => setError(null)} className="text-rose-400 hover:text-rose-200">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navigation Tabs (5 Clean Sections) */}
        <div className="flex items-center space-x-1 border-b border-zinc-800 px-6 pt-2 overflow-x-auto text-xs scrollbar-none">
          {[
            { id: "overview", label: "Overview", icon: User },
            {
              id: "access",
              label: "Access & Permissions",
              icon: Shield,
              count: data?.overrides?.length > 0 ? `${data.overrides.length} Overrides` : undefined,
            },
            {
              id: "security",
              label: "Security & Sessions",
              icon: Laptop,
              count: data?.activeSessionsCount,
            },
            { id: "activity", label: "Activity", icon: Calendar },
            { id: "danger", label: "Danger Zone", icon: AlertTriangle },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center space-x-1.5 px-3 py-2.5 border-b-2 font-medium whitespace-nowrap transition cursor-pointer ${
                  isActive
                    ? tab.id === "danger"
                      ? "border-rose-500 text-rose-300 font-semibold"
                      : "border-violet-500 text-violet-300 font-semibold"
                    : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? (tab.id === "danger" ? "text-rose-400" : "text-violet-400") : "text-zinc-500"}`} />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-violet-950 text-violet-300 border border-violet-800/40 font-mono">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {loading && (
            <div className="flex flex-col items-center justify-center py-20 text-zinc-500 space-y-3">
              <RefreshCw className="w-6 h-6 animate-spin text-violet-400" />
              <p className="text-xs">Loading complete Staff Profile...</p>
            </div>
          )}

          {!loading && data && (
            <>
              {/* SECTION 1: PROFILE & OVERVIEW */}
              {activeTab === "overview" && (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3.5 bg-zinc-900/60 rounded-xl border border-zinc-800">
                      <span className="text-zinc-500 block mb-1">Administrative Branch</span>
                      <span className="font-semibold text-white text-sm">
                        {data.staffBranch?.name || "Platform Operations"}
                      </span>
                      <div className="text-[10px] text-zinc-400 font-mono mt-0.5">
                        Branch Code: {data.staffBranch?.code || "PLATFORM"}
                      </div>
                    </div>
                    <div className="p-3.5 bg-zinc-900/60 rounded-xl border border-zinc-800">
                      <span className="text-zinc-500 block mb-1">Assigned Role & Level</span>
                      <span className="font-semibold text-white text-sm">
                        {data.staffRole?.name || data.role}
                      </span>
                      <div className="text-[10px] text-zinc-400 font-mono mt-0.5">
                        Hierarchy Level: Tier {data.staffRole?.hierarchyLevel ?? "1"}
                      </div>
                    </div>
                  </div>

                  {/* Account Metadata */}
                  <div className="p-4 bg-zinc-900/40 rounded-xl border border-zinc-800 text-[11px] text-zinc-400 grid grid-cols-2 gap-3 font-mono">
                    <div>
                      <span className="text-zinc-500 block font-sans text-[10px]">Account Created</span>
                      <span>{new Date(data.createdAt).toLocaleDateString()}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500 block font-sans text-[10px]">Last Active Login</span>
                      <span>{data.lastLoginAt ? new Date(data.lastLoginAt).toLocaleString() : "Never logged in"}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500 block font-sans text-[10px]">Two-Factor (2FA)</span>
                      <span className={data.mfaEnabled ? "text-emerald-400 font-semibold" : "text-amber-400"}>
                        {data.mfaEnabled ? "Enforced & Verified" : "Not Configured"}
                      </span>
                    </div>
                    <div>
                      <span className="text-zinc-500 block font-sans text-[10px]">Current Status</span>
                      <span className="font-semibold text-zinc-200">{data.staffStatus}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* SECTION 2: ROLES & PERMISSIONS */}
              {activeTab === "access" && (
                <div className="space-y-4 text-xs">
                  {/* Pipeline Header */}
                  <div className="p-3.5 bg-violet-950/20 border border-violet-900/30 rounded-xl flex items-center justify-between text-xs">
                    <div>
                      <span className="font-semibold text-violet-300 block">
                        What this person can do ({effectiveSet.size} permissions granted)
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        Based on {data.staffRole?.name || data.role} defaults with personal overrides.
                      </span>
                    </div>
                    {data.overrides?.length > 0 && isSuperAdmin && (
                      <button
                        onClick={handleResetAllOverrides}
                        className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer border border-zinc-700"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset All to Defaults</span>
                      </button>
                    )}
                  </div>

                  {/* Search Bar */}
                  <div className="relative w-full">
                    <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={permSearch}
                      onChange={(e) => setPermSearch(e.target.value)}
                      placeholder="Search permissions by name, description, or key..."
                      className="w-full pl-9 pr-4 py-2 bg-zinc-900/90 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
                    />
                  </div>

                  {/* Overrides Table grouped by friendly categories */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-white text-xs uppercase tracking-wider">
                        Personal Permission Overrides
                      </h4>
                      <span className="text-[10px] text-zinc-400">
                        3-state: Role Default / Allow / Deny
                      </span>
                    </div>

                    <div className="divide-y divide-zinc-800/60 border border-zinc-800 rounded-xl bg-zinc-900/40 overflow-hidden">
                      {FRIENDLY_PERMISSION_CATEGORIES.filter((c) => c.id !== "owner_only").map((cat) => {
                        const filteredIds = cat.permissionIds.filter((pId) => {
                          if (!permSearch.trim()) return true;
                          const p = PERMISSION_REGISTRY.find((perm) => perm.id === pId);
                          if (!p) return false;
                          const q = permSearch.toLowerCase().trim();
                          return (
                            p.label.toLowerCase().includes(q) ||
                            p.description.toLowerCase().includes(q) ||
                            p.id.toLowerCase().includes(q)
                          );
                        });
                        if (filteredIds.length === 0) return null;
                        return (
                          <div key={cat.id} className="p-3 space-y-2">
                            <span className="text-[11px] font-bold text-zinc-300 uppercase font-mono tracking-wider block">
                              {cat.name}
                            </span>
                            <div className="space-y-1.5">
                              {filteredIds.map((pId) => {
                                const perm = PERMISSION_REGISTRY.find((p) => p.id === pId);
                                if (!perm) return null;

                                const currentSetting = overrideMap.get(pId) || "DEFAULT";
                                const isAllowedByCeiling = ceilingSet.has(pId);
                                const isEffective = effectiveSet.has(pId);
                                const isUpdating = updatingOverride === pId;

                                return (
                                  <div
                                    key={pId}
                                    className="p-2.5 rounded-lg bg-zinc-950/40 border border-zinc-800/60 flex items-center justify-between gap-3"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-2">
                                        <span className="font-semibold text-white text-xs">
                                          {perm.label}
                                        </span>
                                        {!isAllowedByCeiling && (
                                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-zinc-800 text-zinc-400 border border-zinc-700 font-mono">
                                            Blocked by Branch Limit
                                          </span>
                                        )}
                                        {isEffective && (
                                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-950 text-emerald-300 border border-emerald-800/40 font-mono">
                                            Active
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                                        {perm.description}
                                      </p>
                                    </div>

                                    {/* 3-State Override Selector */}
                                    <div className="flex items-center gap-1 shrink-0">
                                      {isUpdating ? (
                                        <span className="w-4 h-4 border-2 border-violet-400/30 border-t-violet-400 rounded-full animate-spin" />
                                      ) : (
                                        <>
                                          <button
                                            type="button"
                                            disabled={!isSuperAdmin}
                                            onClick={() => handleOverrideChange(pId, "DEFAULT")}
                                            className={`px-2 py-1 rounded text-[10px] font-mono transition cursor-pointer ${
                                              currentSetting === "DEFAULT"
                                                ? "bg-zinc-700 text-white font-bold"
                                                : "text-zinc-500 hover:text-zinc-300"
                                            }`}
                                            title="Use role default (no personal override)"
                                          >
                                            Default
                                          </button>
                                          <button
                                            type="button"
                                            disabled={!isSuperAdmin || !isAllowedByCeiling}
                                            onClick={() => handleOverrideChange(pId, "ALLOW")}
                                            className={`px-2 py-1 rounded text-[10px] font-mono transition ${
                                              currentSetting === "ALLOW"
                                                ? "bg-emerald-600 text-white font-bold shadow-sm"
                                                : !isAllowedByCeiling
                                                ? "text-zinc-700 cursor-not-allowed"
                                                : "text-zinc-500 hover:text-emerald-300 cursor-pointer"
                                            }`}
                                            title={
                                              !isAllowedByCeiling
                                                ? `Blocked by ${data.staffBranch?.name || "branch"} limit`
                                                : "Explicitly grant permission"
                                            }
                                          >
                                            Allow
                                          </button>
                                          <button
                                            type="button"
                                            disabled={!isSuperAdmin}
                                            onClick={() => handleOverrideChange(pId, "DENY")}
                                            className={`px-2 py-1 rounded text-[10px] font-mono transition cursor-pointer ${
                                              currentSetting === "DENY"
                                                ? "bg-rose-600 text-white font-bold shadow-sm"
                                                : "text-zinc-500 hover:text-rose-300"
                                            }`}
                                            title="Explicitly block permission"
                                          >
                                            Deny
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* SECTION 3: SECURITY & SESSIONS */}
              {activeTab === "security" && (
                <div className="space-y-5 text-xs">
                  {/* Logged-In Devices & Sessions */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-bold text-white text-xs">Logged-In Devices & Sessions</h4>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Active staff browser sessions across desktop and mobile devices.
                        </p>
                      </div>
                      <span className="text-xs font-mono text-zinc-400">
                        {data.sessions?.length || 0} active
                      </span>
                    </div>

                    {data.sessions && data.sessions.length > 0 ? (
                      <div className="space-y-2">
                        {data.sessions.map((s: any) => (
                          <div
                            key={s.id}
                            className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800 flex items-center justify-between gap-3"
                          >
                            <div>
                              <div className="font-semibold text-zinc-200">
                                {s.browserFamily || "Browser"} on {s.osFamily || "Desktop"}
                              </div>
                              <div className="text-[10px] font-mono text-zinc-400 mt-0.5">
                                IP: {s.ipAddress}
                              </div>
                            </div>
                            <div className="text-right text-[10px] text-zinc-500 font-mono">
                              Last active: {new Date(s.lastSeenAt).toLocaleString()}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-6 text-center text-zinc-500 italic bg-zinc-900/30 rounded-xl border border-zinc-800">
                        No active sessions found.
                      </div>
                    )}
                  </div>

                  {/* Emergency Access Eligibility */}
                  {isSuperAdmin && data.role !== "SUPER_ADMIN" && data.role !== "FOUNDER" && (
                    <div className="p-4 bg-rose-950/20 rounded-xl border border-rose-900/30 space-y-2">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-semibold text-rose-300 flex items-center gap-1.5">
                            <Flame className="w-4 h-4 text-rose-400" /> Emergency Break-Glass Access
                          </span>
                          <p className="text-[11px] text-zinc-400 mt-0.5">
                            Allows short-lived emergency override access with mandatory audit justification.
                          </p>
                        </div>
                        <button
                          onClick={handleToggleBreakGlassEligibility}
                          disabled={togglingEligibility}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                            data.isBreakGlassEligible
                              ? "bg-rose-900/40 text-rose-200 border border-rose-700/50 hover:bg-rose-900/60"
                              : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                          }`}
                        >
                          {togglingEligibility
                            ? "Updating..."
                            : data.isBreakGlassEligible
                            ? "Revoke Eligibility"
                            : "Grant Eligibility"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Active Temporary Grants */}
                  <div className="space-y-2">
                    <h4 className="font-bold text-white text-xs">Active Temporary Grants</h4>
                    {data.temporaryGrants && data.temporaryGrants.length > 0 ? (
                      <div className="space-y-2">
                        {data.temporaryGrants.map((tg: any) => {
                          const isExpired = new Date(tg.expiresAt) <= new Date();
                          return (
                            <div
                              key={tg.id}
                              className="p-3 bg-zinc-900/60 rounded-xl border border-zinc-800 flex items-center justify-between"
                            >
                              <div>
                                <div className="font-mono font-semibold text-violet-300">{tg.permission}</div>
                                <div className="text-zinc-400 text-[11px] mt-0.5">{tg.reason}</div>
                                <div className="text-[10px] text-zinc-500 font-mono mt-1">
                                  Expires: {new Date(tg.expiresAt).toLocaleString()}
                                  {isExpired && " (EXPIRED)"}
                                </div>
                              </div>
                              {!isExpired && isSuperAdmin && (
                                <button
                                  onClick={() => handleExtendGrant(tg.id)}
                                  disabled={extendingGrantId === tg.id}
                                  className="px-2.5 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-xs font-semibold transition cursor-pointer"
                                >
                                  {extendingGrantId === tg.id ? "Extending..." : "+ Extend (+24h)"}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-4 text-center text-zinc-500 italic bg-zinc-900/30 rounded-xl border border-zinc-800">
                        No active temporary permission grants.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* SECTION 4: ACTIVITY TIMELINE */}
              {activeTab === "activity" && (
                <div className="space-y-3 text-xs">
                  <p className="text-zinc-400 text-[11px]">
                    Chronological audit records of actions taken by or upon this staff member:
                  </p>
                  {data.timeline && data.timeline.length > 0 ? (
                    <div className="space-y-2 divide-y divide-zinc-800/60">
                      {data.timeline.map((item: any) => (
                        <div key={item.id} className="pt-2.5 flex items-start justify-between gap-3">
                          <div>
                            <span className="px-2 py-0.5 rounded bg-violet-950/60 text-violet-300 font-mono text-[10px] border border-violet-800/40">
                              {item.action}
                            </span>
                            {item.metadata && (
                              <div className="text-zinc-400 text-[11px] mt-1 font-mono break-all">
                                {typeof item.metadata === "string"
                                  ? item.metadata
                                  : JSON.stringify(item.metadata)}
                              </div>
                            )}
                          </div>
                          <span className="text-[10px] text-zinc-500 font-mono shrink-0">
                            {new Date(item.timestamp).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-6 text-center text-zinc-500 italic bg-zinc-900/30 rounded-xl border border-zinc-800">
                      No recent activity recorded.
                    </div>
                  )}
                </div>
              )}

              {/* SECTION 5: DANGER ZONE */}
              {activeTab === "danger" && (
                <div className="space-y-5 text-xs">
                  {/* Suspend / Restore Access Card */}
                  <div className="p-4 bg-zinc-900/60 rounded-xl border border-zinc-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-bold text-white text-xs">Account Operational Status</h4>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          {data.staffStatus === "SUSPENDED"
                            ? "Staff member is currently suspended from administrative operations."
                            : "Staff member has active operational access."}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold ${
                          data.staffStatus === "SUSPENDED"
                            ? "bg-amber-950 text-amber-300 border border-amber-800/40"
                            : "bg-emerald-950 text-emerald-300 border border-emerald-800/40"
                        }`}
                      >
                        {data.staffStatus}
                      </span>
                    </div>

                    {isSuperAdmin && data.role !== "FOUNDER" && data.role !== "SUPER_ADMIN" && (
                      <button
                        type="button"
                        onClick={handleToggleSuspend}
                        disabled={isSuspending}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                          data.staffStatus === "SUSPENDED"
                            ? "bg-emerald-950 text-emerald-300 border border-emerald-800 hover:bg-emerald-900/50"
                            : "bg-amber-950 text-amber-300 border border-amber-800 hover:bg-amber-900/50"
                        }`}
                      >
                        {data.staffStatus === "SUSPENDED" ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Restore Operational Access</span>
                          </>
                        ) : (
                          <>
                            <Ban className="w-3.5 h-3.5" />
                            <span>Suspend Operational Access</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {/* Safe Staff Removal Protocol Card */}
                  <div className="p-4 bg-rose-950/20 rounded-xl border border-rose-900/40 space-y-3">
                    <div>
                      <h4 className="font-bold text-rose-300 text-xs flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-rose-400" /> Safe Staff Removal Protocol
                      </h4>
                      <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                        Safely offboards this person from staff operations while preserving their personal student account, enrolled courses, learning progress, certificates, and wallet balance.
                      </p>
                    </div>

                    <div className="p-3 bg-zinc-950/60 rounded-lg border border-zinc-800/80 space-y-1.5 text-[11px] text-zinc-400">
                      <div className="text-zinc-300 font-semibold text-[10px] uppercase tracking-wider">
                        Protected Invariants:
                      </div>
                      <div className="flex items-center gap-2 text-emerald-400">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>Student account remains active</span>
                      </div>
                      <div className="flex items-center gap-2 text-emerald-400">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>Enrolled courses and lecture completion preserved</span>
                      </div>
                      <div className="flex items-center gap-2 text-emerald-400">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>Wallet balance and financial ledgers preserved</span>
                      </div>
                      <div className="flex items-center gap-2 text-rose-400">
                        <Ban className="w-3.5 h-3.5 shrink-0" />
                        <span>All staff roles, overrides, and permissions revoked</span>
                      </div>
                      <div className="flex items-center gap-2 text-rose-400">
                        <Ban className="w-3.5 h-3.5 shrink-0" />
                        <span>All active staff sessions immediately invalidated</span>
                      </div>
                    </div>

                    {isSuperAdmin &&
                      (data.role === "FOUNDER" || data.role === "SUPER_ADMIN" ? (
                        <div className="p-2.5 bg-zinc-900/60 rounded-lg border border-zinc-800 text-[11px] text-zinc-500 italic">
                          Founder & Owner role is protected and cannot be removed.
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setIsRemoveModalOpen(true)}
                          className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-all flex items-center gap-1.5 shadow-lg shadow-rose-950/40 cursor-pointer"
                        >
                          <UserX className="w-4 h-4" />
                          <span>Remove from Staff Team</span>
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Safe Removal Confirmation Modal */}
        {isRemoveModalOpen && (
          <div className="absolute inset-0 z-30 bg-black/85 backdrop-blur-sm p-6 flex items-center justify-center animate-fade-in">
            <div className="w-full max-w-md bg-zinc-950 border border-rose-500/50 rounded-2xl p-6 shadow-2xl space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-950/60 border border-rose-800/60 flex items-center justify-center text-rose-400 shrink-0">
                  <UserX className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Remove from Staff Operations</h3>
                  <p className="text-xs text-rose-300/90 mt-1 leading-relaxed">
                    Safely offboards <strong>{data?.name || data?.email}</strong> from staff access.
                  </p>
                </div>
              </div>

              {/* Safety Guarantees */}
              <div className="p-3 bg-zinc-900/80 rounded-xl border border-zinc-800 text-xs space-y-1.5 text-zinc-300">
                <p className="font-semibold text-emerald-400 text-[11px]">
                  What happens to this account:
                </p>
                <ul className="list-disc list-inside space-y-1 text-zinc-400 text-[11px]">
                  <li>All staff permissions are immediately revoked.</li>
                  <li>Active sessions across all devices are immediately logged out.</li>
                  <li>
                    <strong className="text-white">Student Account Preserved:</strong> Their learner account,
                    enrolled courses, video progress, and wallet balance remain 100% intact.
                  </li>
                </ul>
              </div>

              {/* Open Support Tickets Warning */}
              {data?.openAssignedTicketsCount > 0 && (
                <div className="p-3 bg-amber-950/40 border border-amber-800/50 rounded-xl text-xs space-y-2">
                  <div className="flex items-center gap-2 text-amber-300 font-semibold text-[11px]">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Open Assigned Support Tickets ({data.openAssignedTicketsCount})</span>
                  </div>
                  <p className="text-[11px] text-zinc-300 leading-snug">
                    This staff member has {data.openAssignedTicketsCount} open support tickets assigned.
                  </p>
                  <label className="flex items-center gap-2 text-[11px] text-amber-200 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={reassignTickets}
                      onChange={(e) => setReassignTickets(e.target.checked)}
                      className="rounded bg-zinc-900 border-zinc-700 text-amber-500"
                    />
                    <span>Reassign tickets to unassigned team queue</span>
                  </label>
                </div>
              )}

              {/* Reason Input */}
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Reason for Removal (recorded in audit log)
                </label>
                <input
                  type="text"
                  value={removalReason}
                  onChange={(e) => setRemovalReason(e.target.value)}
                  placeholder="e.g. Resignation, Offboarding, Role transition..."
                  className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsRemoveModalOpen(false)}
                  disabled={isRemoving}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleExecuteSafeRemoval}
                  disabled={isRemoving}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-all flex items-center gap-1.5 shadow-lg shadow-rose-950/40 cursor-pointer"
                >
                  {isRemoving ? (
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <UserX className="w-3.5 h-3.5" />
                      <span>Confirm Safe Removal</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Quick Actions Footer */}
        {data && data.role !== "SUPER_ADMIN" && isSuperAdmin && (
          <div className="px-6 py-4 border-t border-zinc-800 bg-zinc-900/60 flex items-center justify-between gap-3">
            <span className="text-[11px] text-zinc-500 font-mono">
              Staff ID: {data.id.slice(0, 12)}...
            </span>

            <div className="flex items-center gap-2">
              {/* Suspend / Restore Button */}
              <button
                type="button"
                onClick={handleToggleSuspend}
                disabled={isSuspending}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                  data.staffStatus === "SUSPENDED"
                    ? "bg-emerald-950 text-emerald-300 border border-emerald-800 hover:bg-emerald-900/50"
                    : "bg-amber-950 text-amber-300 border border-amber-800 hover:bg-amber-900/50"
                }`}
              >
                {data.staffStatus === "SUSPENDED" ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Restore Access</span>
                  </>
                ) : (
                  <>
                    <Ban className="w-3.5 h-3.5" />
                    <span>Suspend Access</span>
                  </>
                )}
              </button>

              {/* Safe Removal Button */}
              <button
                type="button"
                onClick={() => setIsRemoveModalOpen(true)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-all flex items-center gap-1.5 shadow-lg shadow-rose-950/40 cursor-pointer"
              >
                <UserX className="w-3.5 h-3.5" />
                <span>Remove from Staff</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
