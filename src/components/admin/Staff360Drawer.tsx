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
  Eye,
  EyeOff,
} from "lucide-react";
import {
  PERMISSION_REGISTRY,
  OWNER_ONLY_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS_3_0,
  StaffRoleCode3,
  getAllPrerequisites,
  getDependentPermissions,
} from "@/lib/permissions/registry";
import { FRIENDLY_PERMISSION_CATEGORIES } from "@/lib/permissions/friendly-sections";
import { ADMIN_NAV_REGISTRY } from "@/lib/permissions/navigation";

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class StaffErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("[StaffErrorBoundary] Caught exception in drawer:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-950/60 text-rose-400 border border-rose-800/50 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-white">Staff Profile Render Error</h4>
            <p className="text-xs text-zinc-400 mt-1 max-w-sm mx-auto">
              A client-side issue occurred while rendering this profile. The console recovered safely.
            </p>
          </div>
          <div className="p-3 bg-zinc-900 border border-zinc-800 rounded-xl text-[11px] font-mono text-rose-300 text-left overflow-x-auto max-h-24">
            {this.state.error?.message || "Unknown rendering exception"}
          </div>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, error: null });
              if (this.props.onReset) this.props.onReset();
            }}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-white transition cursor-pointer"
          >
            Retry Loading Profile
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

interface Staff360DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  staffId: string | null;
  currentUserId?: string | null;
  isSuperAdmin?: boolean;
  canEditPermissions?: boolean;
  onRefreshParent?: () => void;
}

export function Staff360Drawer({
  isOpen,
  onClose,
  staffId,
  currentUserId,
  isSuperAdmin = false,
  canEditPermissions = false,
  onRefreshParent,
}: Staff360DrawerProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<
    "overview" | "access" | "preview" | "security" | "activity" | "danger"
  >("overview");
  const [permSearch, setPermSearch] = useState("");

  const [extendingGrantId, setExtendingGrantId] = useState<string | null>(null);
  const [togglingEligibility, setTogglingEligibility] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [updatingOverride, setUpdatingOverride] = useState<string | null>(null);
  const [dependencyModal, setDependencyModal] = useState<{
    targetPermissionKey: string;
    missingPrereqs: string[];
  } | null>(null);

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

  const isTargetOwner = useMemo(() => {
    if (!data) return false;
    return Boolean(
      data.isPlatformOwner ||
      data.role === "SUPER_ADMIN" ||
      data.staffRole?.code === "FOUNDER"
    );
  }, [data]);

  const canManage = useMemo(() => {
    return isSuperAdmin || Boolean(canEditPermissions);
  }, [isSuperAdmin, canEditPermissions]);

  // Target role preset calculations
  const targetRoleCode = useMemo(() => {
    if (!data) return "SUPPORT" as StaffRoleCode3;
    if (isTargetOwner) return "FOUNDER" as StaffRoleCode3;
    return (data.staffRole?.code || data.role || "SUPPORT") as StaffRoleCode3;
  }, [data, isTargetOwner]);

  const roleDefaultPerms = useMemo(() => {
    return new Set(DEFAULT_ROLE_PERMISSIONS_3_0[targetRoleCode] || []);
  }, [targetRoleCode]);

  const dynamicCounts = useMemo(() => {
    let personalAllows = 0;
    let personalDenies = 0;
    if (data?.overrides) {
      data.overrides.forEach((o: any) => {
        if (o.effect === "ALLOW") personalAllows++;
        else if (o.effect === "DENY") personalDenies++;
      });
    }
    return {
      roleDefaults: roleDefaultPerms.size,
      personalAllows,
      personalDenies,
      effectiveNet: effectiveSet.size,
    };
  }, [data?.overrides, roleDefaultPerms, effectiveSet]);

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
          reason: `Admin toggled Emergency Access eligibility to ${!data.isBreakGlassEligible}`,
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
    effect: "ALLOW" | "DENY" | "DEFAULT",
    skipDependencyPrompt = false
  ) => {
    if (!data || isTargetOwner) return;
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

      if (effect === "ALLOW" && !skipDependencyPrompt) {
        const prereqs = getAllPrerequisites(permissionKey);

        // 1. Authoritative personal DENY invariant check:
        // "Personal DENY behavior must remain authoritative. Do NOT silently override a personal DENY merely to satisfy a dependency."
        const deniedPrereqs = prereqs.filter((p) => overrideMap.get(p) === "DENY");
        if (deniedPrereqs.length > 0) {
          const permDef = PERMISSION_REGISTRY.find((p) => p.id === permissionKey);
          const deniedLabels = deniedPrereqs
            .map((p) => PERMISSION_REGISTRY.find((def) => def.id === p)?.label || p)
            .join(", ");
          throw new Error(
            `Cannot grant "${permDef?.label || permissionKey}" because prerequisite "${deniedLabels}" is explicitly set to personal DENY. Personal DENY is authoritative. Please remove the DENY override first.`
          );
        }

        // 2. Check if any prerequisite is currently missing (not effective)
        const missingPrereqs = prereqs.filter((p) => !effectiveSet.has(p));
        if (missingPrereqs.length > 0) {
          setDependencyModal({
            targetPermissionKey: permissionKey,
            missingPrereqs,
          });
          setUpdatingOverride(null);
          return;
        }
      }

      let warningNote = "";
      if ((effect === "DENY" || effect === "DEFAULT") && effectiveSet.has(permissionKey)) {
        const activeDependents = getDependentPermissions(permissionKey).filter((depId) =>
          effectiveSet.has(depId)
        );
        if (activeDependents.length > 0) {
          const depLabels = activeDependents
            .map((id) => PERMISSION_REGISTRY.find((p) => p.id === id)?.label || id)
            .join(", ");
          warningNote = ` Note: Active dependent capabilities (${depLabels}) will become ineffective.`;
        }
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
      if (!res.ok) throw new Error(resJson.error || "Failed to set permission override");

      setActionSuccess(`Override updated: ${permissionKey} set to ${effect}.${warningNote}`);
      if (staffId) fetchStaff360(staffId);
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUpdatingOverride(null);
    }
  };

  const handleConfirmEnableWithPrerequisites = async () => {
    if (!dependencyModal || !data) return;
    const { targetPermissionKey, missingPrereqs } = dependencyModal;
    setDependencyModal(null);
    setUpdatingOverride(targetPermissionKey);
    setError(null);

    try {
      // 1. Enable each missing prerequisite
      for (const prereqKey of missingPrereqs) {
        const res = await fetch("/api/admin/staff/permissions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "USER_OVERRIDE",
            userId: data.id,
            permissionKey: prereqKey,
            effect: "ALLOW",
            reason: `Prerequisite automatically granted to satisfy ${targetPermissionKey}`,
          }),
        });
        const resJson = await res.json();
        if (!res.ok) throw new Error(resJson.error || `Failed to grant prerequisite ${prereqKey}`);
      }

      // 2. Enable target permission
      const resTarget = await fetch("/api/admin/staff/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "USER_OVERRIDE",
          userId: data.id,
          permissionKey: targetPermissionKey,
          effect: "ALLOW",
          reason: `Granted along with required prerequisites`,
        }),
      });
      const resTargetJson = await resTarget.json();
      if (!resTarget.ok) throw new Error(resTargetJson.error || `Failed to grant ${targetPermissionKey}`);

      const targetLabel = PERMISSION_REGISTRY.find((p) => p.id === targetPermissionKey)?.label || targetPermissionKey;
      const prereqLabels = missingPrereqs
        .map((p) => PERMISSION_REGISTRY.find((def) => def.id === p)?.label || p)
        .join(", ");

      setActionSuccess(`Successfully granted ${targetLabel} and enabled required prerequisites: ${prereqLabels}.`);
      if (staffId) fetchStaff360(staffId);
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUpdatingOverride(null);
    }
  };

  const handleResetAllOverrides = async () => {
    if (!data || isTargetOwner) return;
    if (!confirm(`Are you sure you want to reset all overrides for ${data.name || data.email} to Role Defaults?`)) {
      return;
    }
    setError(null);
    try {
      const res = await fetch("/api/admin/staff/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "RESET_USER_OVERRIDES",
          userId: data.id,
          reason: `All personal overrides reset to defaults via Staff 360`,
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || "Failed to reset overrides");

      setActionSuccess("All personal overrides have been cleared. Role defaults restored.");
      if (staffId) fetchStaff360(staffId);
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleToggleSuspend = async () => {
    if (!data || isTargetOwner) return;
    setIsSuspending(true);
    setError(null);
    try {
      const isCurrentlySuspended = data.staffStatus === "SUSPENDED";
      const action = isCurrentlySuspended ? "RESTORE_ACCESS" : "SUSPEND_ACCESS";
      const res = await fetch("/api/admin/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          staffId: data.id,
          reason: isCurrentlySuspended
            ? "Admin restored privileged staff console access"
            : "Admin temporarily suspended privileged staff console access",
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || `Failed to ${action}`);

      setActionSuccess(
        isCurrentlySuspended
          ? `Privileged console access restored for ${data.name || data.email}.`
          : `Privileged access suspended for ${data.name || data.email}.`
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
    if (!data || isTargetOwner) return;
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
                {isTargetOwner && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    Platform Owner
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400 font-mono mt-0.5">{data?.email}</p>
              <div className="flex items-center gap-2 mt-2">
                <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[11px] font-semibold border border-zinc-700">
                  {data?.staffBranch?.name || "Platform Operations"}
                </span>
                <span className="px-2 py-0.5 rounded bg-violet-950/60 text-violet-300 text-[11px] font-medium border border-violet-800/40">
                  {data?.staffRole?.name || (isTargetOwner ? "Founder" : data?.role || "Staff")}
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
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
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
            <button type="button" onClick={() => setActionSuccess(null)} className="text-emerald-400 hover:text-emerald-200">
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
            <button type="button" onClick={() => setError(null)} className="text-rose-400 hover:text-rose-200">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navigation Tabs (Overview, Access, Preview, Security, Activity, Danger) */}
        <div className="flex items-center space-x-1 border-b border-zinc-800 px-6 pt-2 overflow-x-auto text-xs scrollbar-none">
          {[
            { id: "overview", label: "Overview", icon: User },
            {
              id: "access",
              label: "Access & Overrides",
              icon: Shield,
              count: data?.overrides?.length > 0 ? `${data.overrides.length}` : undefined,
            },
            {
              id: "preview",
              label: "Preview Access",
              icon: Eye,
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
                type="button"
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

        {/* Drawer Body Wrapped in Error Boundary */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <StaffErrorBoundary onReset={() => staffId && fetchStaff360(staffId)}>
            {loading && (
              <div className="flex flex-col items-center justify-center py-20 text-zinc-500 space-y-3">
                <RefreshCw className="w-6 h-6 animate-spin text-violet-400" />
                <p className="text-xs">Loading complete Staff Profile...</p>
              </div>
            )}

            {!loading && data && (
              <>
                {/* TAB 1: OVERVIEW */}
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
                          {data.staffRole?.name || (isTargetOwner ? "Founder" : data.role || "Staff")}
                        </span>
                        <div className="text-[10px] text-zinc-400 font-mono mt-0.5">
                          Hierarchy Level: Tier {data.staffRole?.hierarchyLevel ?? (isTargetOwner ? 1 : "—")}
                        </div>
                      </div>
                    </div>

                    {/* Account Metadata */}
                    <div className="p-4 bg-zinc-900/40 rounded-xl border border-zinc-800 text-[11px] text-zinc-400 grid grid-cols-2 gap-3 font-mono">
                      <div>
                        <span className="text-zinc-500 block font-sans text-[10px]">Account Created</span>
                        <span>{data.createdAt ? new Date(data.createdAt).toLocaleDateString() : "Unknown"}</span>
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
                        <span className="font-semibold text-zinc-200">{data.staffStatus || "ACTIVE"}</span>
                      </div>
                    </div>

                    {isTargetOwner && (
                      <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-800/40 flex items-start gap-2.5 text-amber-300">
                        <Shield className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-bold text-xs block">Platform Owner Account</span>
                          <p className="text-[11px] text-amber-200/80 mt-0.5">
                            This staff profile belongs to the sole platform Owner. All capabilities are granted implicitly by platform security invariants.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: ACCESS & PERMISSION OVERRIDES */}
                {activeTab === "access" && (
                  <div className="space-y-4 text-xs">
                    {/* Dynamic Metrics Summary Header */}
                    <div className="p-4 bg-zinc-900/60 border border-zinc-800 rounded-xl space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="text-[10px] uppercase font-mono text-zinc-400 block tracking-wider">
                            Role Baseline Presets
                          </span>
                          <span className="text-sm font-bold text-white">
                            {data.staffRole?.name || (isTargetOwner ? "Founder" : targetRoleCode)}
                          </span>
                        </div>
                        {data.overrides?.length > 0 && canManage && !isTargetOwner && (
                          <button
                            type="button"
                            onClick={handleResetAllOverrides}
                            className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer border border-zinc-700"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Reset All to Defaults</span>
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-4 gap-2 pt-1 border-t border-zinc-800/60 text-center font-mono">
                        <div className="p-2 rounded-lg bg-zinc-950/60 border border-zinc-800">
                          <div className="text-[10px] text-zinc-400">Role Defaults</div>
                          <div className="text-sm font-bold text-zinc-200 mt-0.5">{dynamicCounts.roleDefaults}</div>
                        </div>
                        <div className="p-2 rounded-lg bg-emerald-950/30 border border-emerald-800/40">
                          <div className="text-[10px] text-emerald-400">Personal Allows</div>
                          <div className="text-sm font-bold text-emerald-300 mt-0.5">+{dynamicCounts.personalAllows}</div>
                        </div>
                        <div className="p-2 rounded-lg bg-rose-950/30 border border-rose-800/40">
                          <div className="text-[10px] text-rose-400">Personal Denies</div>
                          <div className="text-sm font-bold text-rose-300 mt-0.5">-{dynamicCounts.personalDenies}</div>
                        </div>
                        <div className="p-2 rounded-lg bg-violet-950/30 border border-violet-800/40">
                          <div className="text-[10px] text-violet-400">Effective Net</div>
                          <div className="text-sm font-bold text-violet-300 mt-0.5">{dynamicCounts.effectiveNet}</div>
                        </div>
                      </div>
                    </div>

                    {/* Search Bar */}
                    <div className="relative w-full">
                      <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={permSearch}
                        onChange={(e) => setPermSearch(e.target.value)}
                        placeholder="Search permissions by label, description, or id..."
                        className="w-full pl-9 pr-4 py-2 bg-zinc-900/90 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
                      />
                    </div>

                    {/* 3-State Column Structure */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-[10px] text-zinc-400 uppercase font-mono px-1">
                        <span>Permission & Role Default</span>
                        <div className="flex items-center gap-6">
                          <span>Personal Override</span>
                          <span>Effective</span>
                        </div>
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

                                  const isRoleDefaultGranted = roleDefaultPerms.has(pId);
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
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span className="font-semibold text-white text-xs">
                                            {perm.label}
                                          </span>
                                          <span className="text-[9px] font-mono text-zinc-500">
                                            {perm.id}
                                          </span>
                                          {/* Column 1: Role Default Status */}
                                          <span
                                            className={`text-[9px] px-1.5 py-0.2 rounded font-mono border ${
                                              isRoleDefaultGranted
                                                ? "bg-zinc-800 text-zinc-300 border-zinc-700"
                                                : "bg-zinc-900 text-zinc-500 border-zinc-800"
                                            }`}
                                          >
                                            Role: {isRoleDefaultGranted ? "Granted" : "Denied"}
                                          </span>
                                          {!isAllowedByCeiling && (
                                            <span className="text-[9px] px-1.5 py-0.2 rounded bg-zinc-800 text-zinc-400 border border-zinc-700 font-mono">
                                              Ceiling Limit
                                            </span>
                                          )}
                                        </div>
                                        <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                                          {perm.description}
                                        </p>
                                        {/* Prerequisite warning & resolution */}
                                        {(() => {
                                          const prereqs = getAllPrerequisites(pId);
                                          const missingPrereqs = prereqs.filter((dep) => !effectiveSet.has(dep));
                                          const isGrantedOrAllowed = currentSetting === "ALLOW" || isRoleDefaultGranted;
                                          if (!isGrantedOrAllowed || isEffective || missingPrereqs.length === 0) return null;

                                          const missingLabels = missingPrereqs
                                            .map((m) => PERMISSION_REGISTRY.find((p) => p.id === m)?.label || m)
                                            .join(", ");

                                          return (
                                            <div className="mt-2 p-2 rounded-lg bg-amber-950/20 border border-amber-800/40 text-[11px] text-amber-300 flex items-center justify-between gap-2">
                                              <div className="flex items-center gap-1.5 min-w-0">
                                                <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                                <span className="truncate">
                                                  Requires missing prerequisites: <strong>{missingLabels}</strong>
                                                </span>
                                              </div>
                                              {canManage && !isTargetOwner && (
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    const deniedPrereqs = missingPrereqs.filter((p) => overrideMap.get(p) === "DENY");
                                                    if (deniedPrereqs.length > 0) {
                                                      const deniedLabels = deniedPrereqs
                                                        .map((p) => PERMISSION_REGISTRY.find((def) => def.id === p)?.label || p)
                                                        .join(", ");
                                                      setError(`Cannot enable prerequisites because "${deniedLabels}" is explicitly set to personal DENY.`);
                                                      return;
                                                    }
                                                    setDependencyModal({ targetPermissionKey: pId, missingPrereqs });
                                                  }}
                                                  className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 font-semibold cursor-pointer shrink-0 text-[10px]"
                                                >
                                                  Resolve
                                                </button>
                                              )}
                                            </div>
                                          );
                                        })()}
                                      </div>

                                      {/* Column 2: Personal Override Selector + Column 3: Effective Result */}
                                      <div className="flex items-center gap-2 shrink-0">
                                        {/* Column 2: 3-State Controls */}
                                        {isUpdating ? (
                                          <span className="w-4 h-4 border-2 border-violet-400/30 border-t-violet-400 rounded-full animate-spin" />
                                        ) : (
                                          <div className="flex items-center gap-1">
                                            <button
                                              type="button"
                                              disabled={!canManage || isTargetOwner}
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
                                              disabled={!canManage || isTargetOwner || !isAllowedByCeiling}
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
                                              disabled={!canManage || isTargetOwner}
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
                                          </div>
                                        )}

                                        {/* Column 3: Effective Result Badge */}
                                        <div className="w-16 text-right">
                                          {isEffective ? (
                                            <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800/40 font-bold font-mono">
                                              Allowed
                                            </span>
                                          ) : (
                                            <span className="text-[10px] px-2 py-0.5 rounded bg-zinc-900 text-zinc-500 border border-zinc-800 font-mono">
                                              Denied
                                            </span>
                                          )}
                                        </div>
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

                {/* TAB 3: FOUNDER PREVIEW ACCESS MODE */}
                {activeTab === "preview" && (
                  <div className="space-y-4 text-xs">
                    <div className="p-3.5 bg-violet-950/20 border border-violet-900/30 rounded-xl space-y-1">
                      <div className="flex items-center gap-2 text-violet-300 font-bold text-xs">
                        <Eye className="w-4 h-4 text-violet-400" />
                        <span>Deterministic Access Snapshot</span>
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        Exact server-calculated preview of console modules, pages, and key operational capabilities available to {data.name || data.email}.
                      </p>
                    </div>

                    {/* Navigation Pages Preview */}
                    <div className="space-y-2">
                      <h4 className="font-bold text-white text-xs uppercase tracking-wider font-mono">
                        Admin Console Pages
                      </h4>
                      <div className="border border-zinc-800 rounded-xl bg-zinc-900/40 divide-y divide-zinc-800/60 overflow-hidden">
                        {ADMIN_NAV_REGISTRY.map((nav) => {
                          const isPageAvailable = isTargetOwner || (
                            nav.requiredAnyPermissions
                              ? nav.requiredAnyPermissions.some((p) => effectiveSet.has(p))
                              : true
                          );

                          return (
                            <div key={nav.id} className="p-2.5 flex items-center justify-between gap-3">
                              <div>
                                <div className="font-semibold text-white text-xs flex items-center gap-2">
                                  <span>{nav.label}</span>
                                  <span className="text-[10px] text-zinc-500 font-mono">{nav.href}</span>
                                </div>
                                <div className="text-[11px] text-zinc-400 mt-0.5">
                                  {nav.description}
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold shrink-0 ${
                                  isPageAvailable
                                    ? "bg-emerald-950 text-emerald-300 border border-emerald-800/40"
                                    : "bg-zinc-900 text-zinc-500 border border-zinc-800"
                                }`}
                              >
                                {isPageAvailable ? "Accessible" : "Hidden / Locked"}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Key Actions Preview */}
                    <div className="space-y-2">
                      <h4 className="font-bold text-white text-xs uppercase tracking-wider font-mono">
                        Critical Operational Actions
                      </h4>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { label: "Create Courses", perm: "courses.create" },
                          { label: "Edit Curriculum", perm: "courses.manage" },
                          { label: "Publish Courses", perm: "courses.publish" },
                          { label: "Delete Courses", perm: "courses.delete" },
                          { label: "Manage Pricing Region", perm: "student.region.manage" },
                          { label: "Manage Membership Tiers", perm: "membership.tiers.manage" },
                          { label: "Edit Access Matrix", perm: "membership.access_matrix.manage" },
                          { label: "Verify Payments", perm: "payments.verify" },
                          { label: "Refund Payments", perm: "payments.refund" },
                          { label: "Adjust Wallets", perm: "wallet.adjust" },
                          { label: "Suspend Accounts", perm: "users.suspend" },
                          { label: "Revoke Sessions", perm: "users.sessions.revoke" },
                          { label: "Escalate Tickets", perm: "support.ticket.escalate" },
                          { label: "Invite Staff", perm: "staff.invite" },
                          { label: "Edit Overrides", perm: "staff.permission.edit" },
                        ].map((act) => {
                          const isAllowed = isTargetOwner || effectiveSet.has(act.perm);
                          return (
                            <div
                              key={act.perm}
                              className="p-2 rounded-lg bg-zinc-900/60 border border-zinc-800 flex items-center justify-between"
                            >
                              <span className="font-medium text-zinc-300 text-[11px]">{act.label}</span>
                              <span
                                className={`text-[10px] font-mono px-1.5 py-0.2 rounded font-bold ${
                                  isAllowed
                                    ? "bg-emerald-950 text-emerald-300 border border-emerald-800/40"
                                    : "bg-zinc-900 text-zinc-500 border border-zinc-800"
                                }`}
                              >
                                {isAllowed ? "Granted" : "Blocked"}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 4: SECURITY & SESSIONS */}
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
                              className="p-3 bg-zinc-900/40 border border-zinc-800 rounded-xl flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-300">
                                  <Laptop className="w-4 h-4" />
                                </div>
                                <div>
                                  <div className="font-semibold text-white">
                                    {s.browserFamily || "Browser"} on {s.osFamily || "Desktop"}
                                  </div>
                                  <div className="text-[11px] text-zinc-400 font-mono mt-0.5">
                                    IP: {s.ipAddress}
                                  </div>
                                </div>
                              </div>
                              <div className="text-right text-[11px] text-zinc-400 font-mono">
                                <div>Last active:</div>
                                <div>{s.lastSeenAt ? new Date(s.lastSeenAt).toLocaleString() : "Active now"}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="p-4 rounded-xl bg-zinc-900/30 border border-zinc-800 text-center text-zinc-500 italic">
                          No active login sessions recorded.
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 5: ACTIVITY TIMELINE */}
                {activeTab === "activity" && (
                  <div className="space-y-3 text-xs">
                    <h4 className="font-bold text-white text-xs">Administrative Audit Timeline</h4>
                    {data.timeline && data.timeline.length > 0 ? (
                      <div className="divide-y divide-zinc-800/60 border border-zinc-800 rounded-xl bg-zinc-900/40 overflow-hidden">
                        {data.timeline.map((item: any) => (
                          <div key={item.id} className="p-3 flex items-start justify-between gap-3">
                            <div>
                              <span className="font-semibold text-zinc-200 block">{item.action}</span>
                              {item.metadata && (
                                <pre className="text-[10px] text-zinc-400 font-mono mt-1 overflow-x-auto max-w-sm">
                                  {typeof item.metadata === "string" ? item.metadata : JSON.stringify(item.metadata, null, 2)}
                                </pre>
                              )}
                            </div>
                            <span className="text-[10px] text-zinc-500 font-mono shrink-0">
                              {item.timestamp ? new Date(item.timestamp).toLocaleString() : ""}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-6 rounded-xl bg-zinc-900/30 border border-zinc-800 text-center text-zinc-500 italic">
                        No recent audit log activity found for this staff account.
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 6: DANGER ZONE */}
                {activeTab === "danger" && (
                  <div className="space-y-4 text-xs">
                    {isTargetOwner ? (
                      <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-800/40 text-amber-300 space-y-1">
                        <span className="font-bold block">Immutable Platform Owner</span>
                        <p className="text-[11px] text-amber-200/80">
                          The sole platform owner account cannot be suspended, removed, or offboarded through the console.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="p-4 rounded-xl bg-rose-950/20 border border-rose-900/40 space-y-2">
                          <span className="font-bold text-rose-300 block">Suspend Staff Privileges</span>
                          <p className="text-[11px] text-zinc-400">
                            Temporarily disables access to privileged administrative consoles without modifying student records.
                          </p>
                          <button
                            type="button"
                            onClick={handleToggleSuspend}
                            disabled={isSuspending}
                            className={`px-3 py-1.5 rounded-xl font-semibold transition cursor-pointer ${
                              data.staffStatus === "SUSPENDED"
                                ? "bg-emerald-950 text-emerald-300 border border-emerald-800 hover:bg-emerald-900"
                                : "bg-amber-950 text-amber-300 border border-amber-800 hover:bg-amber-900"
                            }`}
                          >
                            {data.staffStatus === "SUSPENDED" ? "Restore Access" : "Suspend Access"}
                          </button>
                        </div>

                        <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-800/50 space-y-2">
                          <span className="font-bold text-rose-300 block">Offboard & Revert to Learner</span>
                          <p className="text-[11px] text-zinc-400">
                            Safely removes all staff roles, teams, and personal overrides, reverting the account to a standard student.
                          </p>
                          <button
                            type="button"
                            onClick={() => setIsRemoveModalOpen(true)}
                            className="px-3 py-1.5 rounded-xl font-bold bg-rose-600 hover:bg-rose-500 text-white transition cursor-pointer shadow-lg shadow-rose-950/40"
                          >
                            Remove from Staff
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </StaffErrorBoundary>
        </div>

        {/* Modal: Safe Removal Confirmation */}
        {isRemoveModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-zinc-950 border border-zinc-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-950/60 text-rose-400 border border-rose-800/50 flex items-center justify-center shrink-0">
                  <UserX className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Confirm Staff Offboarding</h4>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Revoking staff privileges for {data?.name || data?.email}
                  </p>
                </div>
              </div>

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

        {/* MODAL: PREREQUISITE DEPENDENCY RESOLUTION */}
        {dependencyModal && (
          <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl p-5 shadow-2xl space-y-4">
              <div className="flex items-center gap-2.5 text-amber-400">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <h3 className="text-sm font-bold text-white">Prerequisites Required</h3>
              </div>

              <p className="text-xs text-zinc-300 leading-relaxed">
                To activate{" "}
                <strong>
                  {PERMISSION_REGISTRY.find((p) => p.id === dependencyModal.targetPermissionKey)?.label ||
                    dependencyModal.targetPermissionKey}
                </strong>
                , the employee must also hold the following prerequisite permissions:
              </p>

              <div className="p-3 bg-zinc-950 rounded-xl border border-zinc-800 space-y-1.5">
                <span className="text-[10px] font-mono uppercase text-zinc-500 font-bold block">
                  Required Prerequisite Permissions:
                </span>
                <ul className="space-y-1 text-xs">
                  {dependencyModal.missingPrereqs.map((pKey) => {
                    const def = PERMISSION_REGISTRY.find((p) => p.id === pKey);
                    return (
                      <li key={pKey} className="flex items-center gap-2 text-zinc-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                        <span>{def?.label || pKey}</span>
                        <span className="text-[10px] font-mono text-zinc-500">({pKey})</span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Would you like to grant these required permissions as personal overrides now?
              </p>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setDependencyModal(null)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmEnableWithPrerequisites}
                  className="px-4 py-1.5 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white shadow-md shadow-amber-900/30 flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Enable Required Permissions</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        {data && (
          <div className="px-6 py-4 border-t border-zinc-800 bg-zinc-900/60 flex items-center justify-between gap-3">
            <span className="text-[11px] text-zinc-500 font-mono">
              Staff ID: {data.id ? data.id.slice(0, 12) + "..." : "—"}
            </span>

            {isTargetOwner ? (
              <span className="text-[11px] text-amber-400 font-mono font-semibold flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5" />
                <span>Protected Platform Owner</span>
              </span>
            ) : canManage ? (
              <div className="flex items-center gap-2">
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

                <button
                  type="button"
                  onClick={() => setIsRemoveModalOpen(true)}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-all flex items-center gap-1.5 shadow-lg shadow-rose-950/40 cursor-pointer"
                >
                  <UserX className="w-3.5 h-3.5" />
                  <span>Remove from Staff</span>
                </button>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
