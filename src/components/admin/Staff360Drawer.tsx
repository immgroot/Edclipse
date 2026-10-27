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
  ArrowUp,
  ArrowDown,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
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
import {
  formatAuditEvent,
  AuditCategory,
  AUDIT_CATEGORIES,
} from "@/lib/audit/formatter";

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
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 max-w-sm mx-auto">
              A client-side issue occurred while rendering this profile. The console recovered safely.
            </p>
          </div>
          <div className="p-3 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-[11px] font-mono text-rose-300 text-left overflow-x-auto max-h-24">
            {this.state.error?.message || "Unknown rendering exception"}
          </div>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, error: null });
              if (this.props.onReset) this.props.onReset();
            }}
            className="px-4 py-2 rounded-xl text-xs font-semibold dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-white transition cursor-pointer"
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
  onOpenDesigner?: (staffId: string) => void;
}

export function Staff360Drawer({
  isOpen,
  onClose,
  staffId,
  currentUserId,
  isSuperAdmin = false,
  canEditPermissions = false,
  onRefreshParent,
  onOpenDesigner,
}: Staff360DrawerProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<
    "overview" | "access" | "preview" | "security" | "activity"
  >("overview");
  const [permSearch, setPermSearch] = useState("");
  const [activityCategory, setActivityCategory] = useState<AuditCategory>("ALL");
  const [expandedTechnicalIds, setExpandedTechnicalIds] = useState<Set<string>>(new Set());

  // Role Promotion & Demotion Modal State
  const [roleChangeModal, setRoleChangeModal] = useState<{
    targetRole: StaffRoleCode3;
    type: "PROMOTE" | "DEMOTE";
    gainedPerms: string[];
    lostPerms: string[];
    ceilingWarnings: string[];
  } | null>(null);
  const [isChangingRole, setIsChangingRole] = useState(false);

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

  const activeTempGrants = useMemo(() => {
    if (!data?.temporaryGrants || !Array.isArray(data.temporaryGrants)) return [];
    const now = new Date();
    return data.temporaryGrants.filter(
      (g: any) => g.status === "ACTIVE" && new Date(g.expiresAt) > now
    );
  }, [data?.temporaryGrants]);

  const CANONICAL_ORDINARY_HIERARCHY: StaffRoleCode3[] = [
    "SUPPORT",
    "MODERATOR",
    "HEAD_MODERATOR",
    "ADMINISTRATOR",
    "HEAD_ADMINISTRATOR",
    "CO_FOUNDER",
  ];

  const currentHierarchyIndex = useMemo(() => {
    return CANONICAL_ORDINARY_HIERARCHY.indexOf(targetRoleCode);
  }, [targetRoleCode]);

  const canPromote = useMemo(() => {
    if (isTargetOwner || !canManage) return false;
    return currentHierarchyIndex >= 0 && currentHierarchyIndex < CANONICAL_ORDINARY_HIERARCHY.length - 1;
  }, [isTargetOwner, canManage, currentHierarchyIndex]);

  const canDemote = useMemo(() => {
    if (isTargetOwner || !canManage) return false;
    return currentHierarchyIndex > 0;
  }, [isTargetOwner, canManage, currentHierarchyIndex]);

  const nextPromoteRole = useMemo(() => {
    if (!canPromote) return null;
    return CANONICAL_ORDINARY_HIERARCHY[currentHierarchyIndex + 1];
  }, [canPromote, currentHierarchyIndex]);

  const nextDemoteRole = useMemo(() => {
    if (!canDemote) return null;
    return CANONICAL_ORDINARY_HIERARCHY[currentHierarchyIndex - 1];
  }, [canDemote, currentHierarchyIndex]);

  const openRoleChangePreview = (targetNextRole: StaffRoleCode3, type: "PROMOTE" | "DEMOTE") => {
    const nextPerms = DEFAULT_ROLE_PERMISSIONS_3_0[targetNextRole] || [];
    const currentPermsArr = Array.from(roleDefaultPerms);
    const gainedPerms = nextPerms.filter((p) => !roleDefaultPerms.has(p));
    const lostPerms = currentPermsArr.filter((p) => !nextPerms.includes(p));
    const ceilingWarnings = gainedPerms.filter((p) => ceilingSet.size > 0 && !ceilingSet.has(p));

    setRoleChangeModal({
      targetRole: targetNextRole,
      type,
      gainedPerms,
      lostPerms,
      ceilingWarnings,
    });
  };

  const handleExecuteRoleChange = async () => {
    if (!roleChangeModal || !data) return;
    setIsChangingRole(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: roleChangeModal.type === "PROMOTE" ? "PROMOTE_STAFF" : "DEMOTE_STAFF",
          userId: data.id,
          roleCode: roleChangeModal.targetRole,
        }),
      });
      const resJson = await res.json();
      if (!res.ok) {
        throw new Error(resJson.error || "Failed to update staff role");
      }
      setActionSuccess(resJson.message || `Successfully updated role to ${roleChangeModal.targetRole}.`);
      setRoleChangeModal(null);
      if (staffId) fetchStaff360(staffId);
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsChangingRole(false);
    }
  };

  const toggleTechnicalDetails = (id: string) => {
    setExpandedTechnicalIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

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
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-sm animate-fade-in flex items-center justify-center p-2 sm:p-4 lg:p-6">
      <div className="relative w-full max-w-5xl xl:max-w-6xl max-h-[92vh] h-full sm:h-[90vh] dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white flex items-start justify-between">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-700 flex items-center justify-center font-bold text-white text-lg shadow-lg shadow-violet-950/40 border border-violet-400/30">
              {data?.name ? data.name[0].toUpperCase() : <User className="w-6 h-6" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-stone-900 dark:text-white">{data?.name || "Staff Member"}</h3>
                {isTargetOwner && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    Platform Owner
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400 font-mono mt-0.5">{data?.email}</p>
              <div className="flex items-center gap-2 mt-2">
                <span className="px-2 py-0.5 rounded dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300 text-[11px] font-semibold border dark:border-[#272732] border-stone-300">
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
            className="p-1.5 rounded-lg text-stone-500 dark:text-stone-400 hover:text-white hover:dark:bg-[#181824] hover:bg-stone-100 transition-colors cursor-pointer"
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

        {/* Navigation Tabs (Overview, Access, Preview, Security, Activity) */}
        <div className="flex items-center space-x-1 border-b dark:border-[#272732] border-stone-200 px-6 pt-2 overflow-x-auto text-xs scrollbar-none">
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
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center space-x-1.5 px-3.5 py-2.5 border-b-2 font-medium whitespace-nowrap transition cursor-pointer ${
                  isActive
                    ? "border-violet-500 text-violet-300 font-semibold"
                    : "border-transparent text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? "text-violet-400" : "text-stone-400 dark:text-stone-500"}`} />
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
              <div className="flex flex-col items-center justify-center py-20 text-stone-400 dark:text-stone-500 space-y-3">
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
                      <div className="p-3.5 dark:bg-[#12121a] bg-white rounded-xl border dark:border-[#272732] border-stone-200">
                        <span className="text-stone-400 dark:text-stone-500 block mb-1">Administrative Branch</span>
                        <span className="font-semibold text-white text-sm">
                          {data.staffBranch?.name || "Platform Operations"}
                        </span>
                        <div className="text-[10px] text-stone-500 dark:text-stone-400 font-mono mt-0.5">
                          Branch Code: {data.staffBranch?.code || "PLATFORM"}
                        </div>
                      </div>
                      <div className="p-3.5 dark:bg-[#12121a] bg-white rounded-xl border dark:border-[#272732] border-stone-200">
                        <span className="text-stone-400 dark:text-stone-500 block mb-1">Assigned Role & Level</span>
                        <span className="font-semibold text-white text-sm">
                          {data.staffRole?.name || (isTargetOwner ? "Founder" : data.role || "Staff")}
                        </span>
                        <div className="text-[10px] text-stone-500 dark:text-stone-400 font-mono mt-0.5">
                          Hierarchy Level: Tier {data.staffRole?.hierarchyLevel ?? (isTargetOwner ? 1 : "—")}
                        </div>
                      </div>
                    </div>

                    {/* Account Metadata */}
                    <div className="p-4 dark:bg-[#12121a] bg-white rounded-xl border dark:border-[#272732] border-stone-200 text-[11px] text-stone-500 dark:text-stone-400 grid grid-cols-2 gap-3 font-mono">
                      <div>
                        <span className="text-stone-400 dark:text-stone-500 block font-sans text-[10px]">Account Created</span>
                        <span>{data.createdAt ? new Date(data.createdAt).toLocaleDateString() : "Unknown"}</span>
                      </div>
                      <div>
                        <span className="text-stone-400 dark:text-stone-500 block font-sans text-[10px]">Last Active Login</span>
                        <span>{data.lastLoginAt ? new Date(data.lastLoginAt).toLocaleString() : "Never logged in"}</span>
                      </div>
                      <div>
                        <span className="text-stone-400 dark:text-stone-500 block font-sans text-[10px]">Two-Factor (2FA)</span>
                        <span className={data.mfaEnabled ? "text-emerald-400 font-semibold" : "text-amber-400"}>
                          {data.mfaEnabled ? "Enforced & Verified" : "Not Configured"}
                        </span>
                      </div>
                      <div>
                        <span className="text-stone-400 dark:text-stone-500 block font-sans text-[10px]">Current Status</span>
                        <span className="font-semibold text-stone-800 dark:text-stone-200">{data.staffStatus || "ACTIVE"}</span>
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

                    {!isTargetOwner && (
                      <div className="p-4 dark:bg-[#12121a] bg-white rounded-xl border dark:border-[#272732] border-stone-200 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-mono uppercase text-stone-500 dark:text-stone-400 font-bold block">
                              Staff Role Progression & Hierarchy
                            </span>
                            <span className="text-sm font-bold text-white mt-0.5 block">
                              Current Role: {data.staffRole?.name || targetRoleCode} (Tier {data.staffRole?.hierarchyLevel ?? "—"})
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            {canPromote && nextPromoteRole && (
                              <button
                                type="button"
                                onClick={() => openRoleChangePreview(nextPromoteRole, "PROMOTE")}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border border-emerald-800/60 flex items-center gap-1.5 transition cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                                <span>Promote to {nextPromoteRole.replace(/_/g, " ")}</span>
                              </button>
                            )}
                            {canDemote && nextDemoteRole && (
                              <button
                                type="button"
                                onClick={() => openRoleChangePreview(nextDemoteRole, "DEMOTE")}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-950/80 hover:bg-amber-900 text-amber-300 border border-amber-800/60 flex items-center gap-1.5 transition cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                                <span>Demote to {nextDemoteRole.replace(/_/g, " ")}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 text-[11px] text-stone-500 dark:text-stone-400 font-mono overflow-x-auto pt-1">
                          <span className="text-stone-400 dark:text-stone-500 font-sans text-[10px]">Hierarchy:</span>
                          {CANONICAL_ORDINARY_HIERARCHY.map((r, idx) => (
                            <React.Fragment key={r}>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] ${
                                  r === targetRoleCode
                                    ? "bg-violet-950 text-violet-300 border border-violet-800/50 font-bold"
                                    : "text-stone-400 dark:text-stone-500"
                                }`}
                              >
                                {r.replace(/_/g, " ")}
                              </span>
                              {idx < CANONICAL_ORDINARY_HIERARCHY.length - 1 && (
                                <span className="text-zinc-700">→</span>
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                      </div>
                    )}

                    {!isTargetOwner && (
                      <div className="p-4 dark:bg-[#12121a] bg-white rounded-xl border dark:border-[#272732] border-stone-200 space-y-3">
                        <span className="text-[10px] font-mono uppercase text-stone-500 dark:text-stone-400 font-bold block">
                          Account Lifecycle Controls
                        </span>
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <span className="font-semibold text-stone-800 dark:text-stone-200 block text-xs">
                              {data.staffStatus === "SUSPENDED" ? "Restore Privileges" : "Suspend Privileges"}
                            </span>
                            <p className="text-[11px] text-stone-500 dark:text-stone-400">
                              {data.staffStatus === "SUSPENDED"
                                ? "Restore operational access to administrative consoles."
                                : "Temporarily disables administrative console access."}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={handleToggleSuspend}
                            disabled={isSuspending}
                            className={`px-3 py-1.5 rounded-xl font-semibold transition cursor-pointer shrink-0 text-xs ${
                              data.staffStatus === "SUSPENDED"
                                ? "bg-emerald-950 text-emerald-300 border border-emerald-800 hover:bg-emerald-900"
                                : "bg-amber-950 text-amber-300 border border-amber-800 hover:bg-amber-900"
                            }`}
                          >
                            {data.staffStatus === "SUSPENDED" ? "Restore Access" : "Suspend Access"}
                          </button>
                        </div>

                        <div className="pt-3 border-t dark:border-[#272732] border-stone-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <span className="font-semibold text-rose-300 block text-xs">
                              Offboard & Revert to Learner
                            </span>
                            <p className="text-[11px] text-stone-500 dark:text-stone-400">
                              Safely revokes all staff roles, teams, and personal overrides, reverting the account to a standard student.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIsRemoveModalOpen(true)}
                            className="px-3 py-1.5 rounded-xl font-bold bg-rose-600 hover:bg-rose-500 text-white transition cursor-pointer text-xs shrink-0 shadow-lg shadow-rose-950/40"
                          >
                            Remove from Staff
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: ACCESS & PERMISSION OVERRIDES */}
                {activeTab === "access" && (
                  <div className="space-y-4 text-xs">
                    {onOpenDesigner && !isTargetOwner && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenDesigner(data.id);
                        }}
                        className="w-full py-2.5 px-4 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 text-violet-300 border border-violet-500/40 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer shadow-sm"
                      >
                        <Sliders className="w-4 h-4 text-violet-400" />
                        <span>Open Full-Page Console Access Designer</span>
                      </button>
                    )}

                    {/* Dynamic Metrics Summary Header */}
                    <div className="p-4 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="text-[10px] uppercase font-mono text-stone-500 dark:text-stone-400 block tracking-wider">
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
                            className="px-3 py-1 rounded-lg text-[11px] font-semibold dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer border dark:border-[#272732] border-stone-300"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Reset All to Defaults</span>
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-4 gap-2 pt-1 border-t dark:border-[#272732] border-stone-200 text-center font-mono">
                        <div className="p-2 rounded-lg dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200">
                          <div className="text-[10px] text-stone-500 dark:text-stone-400">Role Defaults</div>
                          <div className="text-sm font-bold text-stone-800 dark:text-stone-200 mt-0.5">{dynamicCounts.roleDefaults}</div>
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
                      <Search className="w-4 h-4 text-stone-400 dark:text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={permSearch}
                        onChange={(e) => setPermSearch(e.target.value)}
                        placeholder="Search permissions by label, description, or id..."
                        className="w-full pl-9 pr-4 py-2 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl text-xs text-stone-900 dark:text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
                      />
                    </div>

                    {/* 3-State Column Structure */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-[10px] text-stone-500 dark:text-stone-400 uppercase font-mono px-1">
                        <span>Permission & Role Default</span>
                        <div className="flex items-center gap-6">
                          <span>Personal Override</span>
                          <span>Effective</span>
                        </div>
                      </div>

                      <div className="divide-y dark:divide-[#272732] divide-stone-200 border dark:border-[#272732] border-stone-200 rounded-xl dark:bg-[#12121a] bg-white overflow-hidden">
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
                              <span className="text-[11px] font-bold text-stone-700 dark:text-stone-300 uppercase font-mono tracking-wider block">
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
                                      className="p-2.5 rounded-lg dark:bg-[#181824] bg-stone-50/40 border dark:border-[#272732] border-stone-200 flex items-center justify-between gap-3"
                                    >
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span className="font-semibold text-stone-900 dark:text-white text-xs">
                                            {perm.label}
                                          </span>
                                          <span className="text-[9px] font-mono text-stone-400 dark:text-stone-500">
                                            {perm.id}
                                          </span>
                                          {/* Column 1: Role Default Status */}
                                          <span
                                            className={`text-[9px] px-1.5 py-0.2 rounded font-mono border ${
                                              isRoleDefaultGranted
                                                ? "dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300 dark:border-[#272732] border-stone-300"
                                                : "dark:bg-[#12121a] bg-stone-50 text-stone-400 dark:text-stone-500 dark:border-[#272732] border-stone-200"
                                            }`}
                                          >
                                            Role: {isRoleDefaultGranted ? "Granted" : "Denied"}
                                          </span>
                                          {!isAllowedByCeiling && (
                                            <span className="text-[9px] px-1.5 py-0.2 rounded dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400 border dark:border-[#272732] border-stone-300 font-mono">
                                              Ceiling Limit
                                            </span>
                                          )}
                                        </div>
                                        <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 leading-snug">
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
                                                  : "text-stone-400 dark:text-stone-500 hover:text-stone-700 dark:text-stone-300"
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
                                                  : "text-stone-400 dark:text-stone-500 hover:text-emerald-300 cursor-pointer"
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
                                                  : "text-stone-400 dark:text-stone-500 hover:text-rose-300"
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
                                            <span className="text-[10px] px-2 py-0.5 rounded dark:bg-[#12121a] bg-stone-50 text-stone-400 dark:text-stone-500 border dark:border-[#272732] border-stone-200 font-mono">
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
                      <p className="text-[11px] text-stone-500 dark:text-stone-400">
                        Exact server-calculated preview of console modules, pages, and key operational capabilities available to {data.name || data.email}.
                      </p>
                    </div>

                    {/* Navigation Pages Preview */}
                    <div className="space-y-2">
                      <h4 className="font-bold text-white text-xs uppercase tracking-wider font-mono">
                        Admin Console Pages
                      </h4>
                      <div className="border dark:border-[#272732] border-stone-200 rounded-xl dark:bg-[#12121a] bg-white divide-y dark:divide-[#272732] divide-stone-200 overflow-hidden">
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
                                  <span className="text-[10px] text-stone-400 dark:text-stone-500 font-mono">{nav.href}</span>
                                </div>
                                <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                                  {nav.description}
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold shrink-0 ${
                                  isPageAvailable
                                    ? "bg-emerald-950 text-emerald-300 border border-emerald-800/40"
                                    : "dark:bg-[#12121a] bg-stone-50 text-stone-400 dark:text-stone-500 border dark:border-[#272732] border-stone-200"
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
                          { label: "Create Courses", perm: "content.courses.create" },
                          { label: "Edit Curriculum", perm: "content.curriculum.sections.edit" },
                          { label: "Publish Courses", perm: "content.courses.publish" },
                          { label: "Delete Courses", perm: "content.courses.delete" },
                          { label: "Manage Pricing Region", perm: "users.detail.region.manage" },
                          { label: "Manage Membership Tiers", perm: "commerce.tiers.create" },
                          { label: "Edit Access Matrix", perm: "commerce.matrix.toggle_access" },
                          { label: "Verify Payments", perm: "commerce.payments.verify" },
                          { label: "Refund Payments", perm: "commerce.payments.refund" },
                          { label: "Adjust Wallets", perm: "users.detail.wallet.adjust" },
                          { label: "Suspend Accounts", perm: "users.detail.account.suspend" },
                          { label: "Revoke Sessions", perm: "users.detail.security.sessions_revoke" },
                          { label: "Escalate Tickets", perm: "support.ticket.escalate" },
                          { label: "Invite Staff", perm: "staff.invitations.create" },
                          { label: "Edit Overrides", perm: "staff.overrides.manage" },
                        ].map((act) => {
                          const isAllowed = isTargetOwner || effectiveSet.has(act.perm);
                          return (
                            <div
                              key={act.perm}
                              className="p-2 rounded-lg dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 flex items-center justify-between"
                            >
                              <span className="font-medium text-stone-700 dark:text-stone-300 text-[11px]">{act.label}</span>
                              <span
                                className={`text-[10px] font-mono px-1.5 py-0.2 rounded font-bold ${
                                  isAllowed
                                    ? "bg-emerald-950 text-emerald-300 border border-emerald-800/40"
                                    : "dark:bg-[#12121a] bg-stone-50 text-stone-400 dark:text-stone-500 border dark:border-[#272732] border-stone-200"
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
                          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                            Active staff browser sessions across desktop and mobile devices.
                          </p>
                        </div>
                        <span className="text-xs font-mono text-stone-500 dark:text-stone-400">
                          {data.sessions?.length || 0} active
                        </span>
                      </div>

                      {data.sessions && data.sessions.length > 0 ? (
                        <div className="space-y-2">
                          {data.sessions.map((s: any) => (
                            <div
                              key={s.id}
                              className="p-3 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-lg dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-300 flex items-center justify-center text-stone-700 dark:text-stone-300">
                                  <Laptop className="w-4 h-4" />
                                </div>
                                <div>
                                  <div className="font-semibold text-white">
                                    {s.browserFamily || "Browser"} on {s.osFamily || "Desktop"}
                                  </div>
                                  <div className="text-[11px] text-stone-500 dark:text-stone-400 font-mono mt-0.5">
                                    IP: {s.ipAddress}
                                  </div>
                                </div>
                              </div>
                              <div className="text-right text-[11px] text-stone-500 dark:text-stone-400 font-mono">
                                <div>Last active:</div>
                                <div>{s.lastSeenAt ? new Date(s.lastSeenAt).toLocaleString() : "Active now"}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="p-4 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 text-center text-stone-400 dark:text-stone-500 italic">
                          No active login sessions recorded.
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 5: ACTIVITY TIMELINE */}
                {activeTab === "activity" && (
                  <div className="space-y-4 text-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b dark:border-[#272732] border-stone-200 pb-3">
                      <div>
                        <h4 className="font-bold text-white text-xs">Administrative Audit Timeline</h4>
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                          Chronological audit record of actions performed by or affecting this staff account.
                        </p>
                      </div>
                      <span className="text-[11px] font-mono text-stone-400 dark:text-stone-500">
                        {data.timeline?.length || 0} event(s) recorded
                      </span>
                    </div>

                    {/* Category Filter Pills */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-[11px]">
                      {[
                        { id: "ALL", label: "All Activity" },
                        { id: "STAFF", label: "Staff & Access" },
                        { id: "BILLING", label: "Billing & Wallet" },
                        { id: "MEMBERSHIP", label: "Memberships" },
                        { id: "COURSES", label: "Courses" },
                        { id: "SECURITY", label: "Security" },
                        { id: "SUPPORT", label: "Support" },
                      ].map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setActivityCategory(cat.id as AuditCategory)}
                          className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer whitespace-nowrap ${
                            activityCategory === cat.id
                              ? "bg-violet-600 text-white font-semibold shadow-xs"
                              : "dark:bg-[#12121a] bg-stone-50 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 border dark:border-[#272732] border-stone-200"
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>

                    {/* Timeline Event Cards */}
                    {(() => {
                      const formattedList = (data.timeline || []).map((item: any) => formatAuditEvent(item));
                      const filteredList =
                        activityCategory === "ALL"
                          ? formattedList
                          : formattedList.filter((e: any) => e.category === activityCategory);

                      if (filteredList.length === 0) {
                        return (
                          <div className="p-8 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 text-center text-stone-400 dark:text-stone-500 italic">
                            No audit log activity found for the selected category.
                          </div>
                        );
                      }

                      const getToneBadge = (tone: string) => {
                        switch (tone) {
                          case "emerald":
                            return "bg-emerald-950/60 text-emerald-300 border-emerald-800/50";
                          case "rose":
                            return "bg-rose-950/60 text-rose-300 border-rose-800/50";
                          case "amber":
                            return "bg-amber-950/60 text-amber-300 border-amber-800/50";
                          case "violet":
                            return "bg-violet-950/60 text-violet-300 border-violet-800/50";
                          case "blue":
                            return "bg-sky-950/60 text-sky-300 border-sky-800/50";
                          default:
                            return "dark:bg-[#12121a] bg-stone-50 text-stone-500 dark:text-stone-400 dark:border-[#272732] border-stone-200";
                        }
                      };

                      return (
                        <div className="space-y-2.5">
                          {filteredList.map((evt: any) => {
                            const isExpanded = expandedTechnicalIds.has(evt.id);
                            return (
                              <div
                                key={evt.id}
                                className="p-3.5 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl space-y-2 hover:dark:border-[#272732] hover:border-stone-300 transition-colors"
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-stone-900 dark:text-stone-100 text-xs">{evt.title}</span>
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-mono border ${getToneBadge(
                                        evt.badgeTone
                                      )}`}
                                    >
                                      {evt.category}
                                    </span>
                                  </div>
                                  <span className="text-[11px] text-stone-400 dark:text-stone-500 font-mono shrink-0">
                                    {evt.formattedDate}
                                  </span>
                                </div>

                                <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">{evt.description}</p>

                                {evt.reason && (
                                  <div className="text-[11px] text-stone-500 dark:text-stone-400 dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 px-2.5 py-1.5 rounded-lg">
                                    <span className="font-semibold text-stone-700 dark:text-stone-300">Reason:</span> {evt.reason}
                                  </div>
                                )}

                                <div className="flex items-center justify-between pt-1 border-t dark:border-[#272732] border-stone-200 text-[11px] text-stone-400 dark:text-stone-500">
                                  <span>
                                    Performed by:{" "}
                                    <span className="text-stone-700 dark:text-stone-300 font-medium">{evt.actorLabel}</span>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => toggleTechnicalDetails(evt.id)}
                                    className="text-[10px] text-violet-400 hover:text-violet-300 flex items-center gap-1 cursor-pointer font-medium"
                                  >
                                    <span>
                                      {isExpanded ? "Hide technical details" : "View technical details"}
                                    </span>
                                    {isExpanded ? (
                                      <ChevronUp className="w-3 h-3" />
                                    ) : (
                                      <ChevronDown className="w-3 h-3" />
                                    )}
                                  </button>
                                </div>

                                {isExpanded && (
                                  <div className="p-2.5 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200/90 rounded-lg text-[10px] font-mono space-y-1 text-stone-500 dark:text-stone-400 animate-fade-in">
                                    <div>
                                      <span className="text-stone-400 dark:text-stone-500">Raw Action:</span>{" "}
                                      <span className="text-stone-700 dark:text-stone-300">{evt.technicalDetails.rawAction}</span>
                                    </div>
                                    <div>
                                      <span className="text-stone-400 dark:text-stone-500">Audit ID:</span> {evt.technicalDetails.auditId}
                                    </div>
                                    <div>
                                      <span className="text-stone-400 dark:text-stone-500">Timestamp:</span>{" "}
                                      {evt.technicalDetails.timestamp}
                                    </div>
                                    {evt.technicalDetails.actorId && (
                                      <div>
                                        <span className="text-stone-400 dark:text-stone-500">Actor ID:</span>{" "}
                                        {evt.technicalDetails.actorId}
                                      </div>
                                    )}
                                    {evt.technicalDetails.userId && (
                                      <div>
                                        <span className="text-stone-400 dark:text-stone-500">Target User ID:</span>{" "}
                                        {evt.technicalDetails.userId}
                                      </div>
                                    )}
                                    <div className="pt-1 border-t border-zinc-900">
                                      <span className="text-stone-400 dark:text-stone-500 block mb-0.5">Payload Metadata:</span>
                                      <pre className="text-[10px] text-stone-500 dark:text-stone-400 overflow-x-auto max-h-36 dark:bg-[#12121a] bg-white p-2 rounded">
                                        {JSON.stringify(evt.technicalDetails.parsedMetadata, null, 2)}
                                      </pre>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </>
            )}
          </StaffErrorBoundary>
        </div>

        {/* Modal: Safe Removal Confirmation */}
        {isRemoveModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-950/60 text-rose-400 border border-rose-800/50 flex items-center justify-center shrink-0">
                  <UserX className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Confirm Staff Offboarding</h4>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Revoking staff privileges for {data?.name || data?.email}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-stone-500 dark:text-stone-400 mb-1">
                  Reason for Removal (recorded in audit log)
                </label>
                <input
                  type="text"
                  value={removalReason}
                  onChange={(e) => setRemovalReason(e.target.value)}
                  placeholder="e.g. Resignation, Offboarding, Role transition..."
                  className="w-full px-3 py-2 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-xs text-stone-900 dark:text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsRemoveModalOpen(false)}
                  disabled={isRemoving}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-[#181824] transition-colors"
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
            <div className="w-full max-w-md dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-2xl p-5 shadow-2xl space-y-4">
              <div className="flex items-center gap-2.5 text-amber-400">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <h3 className="text-sm font-bold text-white">Prerequisites Required</h3>
              </div>

              <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
                To activate{" "}
                <strong>
                  {PERMISSION_REGISTRY.find((p) => p.id === dependencyModal.targetPermissionKey)?.label ||
                    dependencyModal.targetPermissionKey}
                </strong>
                , the employee must also hold the following prerequisite permissions:
              </p>

              <div className="p-3 dark:bg-[#181824] bg-stone-50 rounded-xl border dark:border-[#272732] border-stone-200 space-y-1.5">
                <span className="text-[10px] font-mono uppercase text-stone-400 dark:text-stone-500 font-bold block">
                  Required Prerequisite Permissions:
                </span>
                <ul className="space-y-1 text-xs">
                  {dependencyModal.missingPrereqs.map((pKey) => {
                    const def = PERMISSION_REGISTRY.find((p) => p.id === pKey);
                    return (
                      <li key={pKey} className="flex items-center gap-2 text-stone-800 dark:text-stone-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                        <span>{def?.label || pKey}</span>
                        <span className="text-[10px] font-mono text-stone-400 dark:text-stone-500">({pKey})</span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
                Would you like to grant these required permissions as personal overrides now?
              </p>

              <div className="flex items-center justify-end gap-2 pt-2 border-t dark:border-[#272732] border-stone-200">
                <button
                  type="button"
                  onClick={() => setDependencyModal(null)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-stone-500 dark:text-stone-400 hover:text-white hover:dark:bg-[#181824] hover:bg-stone-100 cursor-pointer"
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

        {/* MODAL: ROLE CHANGE CONFIRMATION PREVIEW */}
        {roleChangeModal && (
          <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-lg dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-2xl p-6 shadow-2xl space-y-4">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                    roleChangeModal.type === "PROMOTE"
                      ? "bg-emerald-950/60 text-emerald-400 border-emerald-800/50"
                      : "bg-amber-950/60 text-amber-400 border-amber-800/50"
                  }`}
                >
                  {roleChangeModal.type === "PROMOTE" ? (
                    <ArrowUp className="w-5 h-5" />
                  ) : (
                    <ArrowDown className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Confirm Role {roleChangeModal.type === "PROMOTE" ? "Promotion" : "Demotion"}
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Modifying operational role for {data?.name || data?.email}
                  </p>
                </div>
              </div>

              {/* Transition Banner */}
              <div className="p-3 dark:bg-[#12121a] bg-white rounded-xl border dark:border-[#272732] border-stone-200 flex items-center justify-center gap-3 text-sm font-semibold">
                <span className="text-stone-500 dark:text-stone-400">{targetRoleCode.replace(/_/g, " ")}</span>
                <span className="text-zinc-600">→</span>
                <span className="text-violet-300 font-bold">
                  {roleChangeModal.targetRole.replace(/_/g, " ")}
                </span>
              </div>

              {/* Baseline Permission Changes */}
              <div className="space-y-2 text-xs">
                <span className="text-[10px] font-mono uppercase text-stone-400 dark:text-stone-500 font-bold block">
                  Role Baseline Impact
                </span>
                <div className="grid grid-cols-2 gap-2 text-center font-mono">
                  <div className="p-2.5 bg-emerald-950/20 border border-emerald-800/40 rounded-xl">
                    <span className="text-[10px] text-emerald-400 block">Inherited Permissions</span>
                    <span className="text-sm font-bold text-emerald-300">
                      +{roleChangeModal.gainedPerms.length}
                    </span>
                  </div>
                  <div className="p-2.5 bg-rose-950/20 border border-rose-800/40 rounded-xl">
                    <span className="text-[10px] text-rose-400 block">Inherited Permissions</span>
                    <span className="text-sm font-bold text-rose-300">
                      -{roleChangeModal.lostPerms.length}
                    </span>
                  </div>
                </div>

                {/* Overrides Preservation Confirmation */}
                <div className="p-3 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl space-y-1.5 text-[11px]">
                  <span className="font-semibold text-stone-700 dark:text-stone-300 block">Preservation Invariants:</span>
                  <div className="flex items-center justify-between text-stone-500 dark:text-stone-400">
                    <span>Personal ALLOW Overrides:</span>
                    <span className="text-emerald-400 font-mono font-semibold">
                      Preserved ({dynamicCounts.personalAllows})
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-stone-500 dark:text-stone-400">
                    <span>Personal DENY Overrides:</span>
                    <span className="text-rose-400 font-mono font-semibold">
                      Preserved ({dynamicCounts.personalDenies})
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-stone-500 dark:text-stone-400">
                    <span>Temporary Permissions:</span>
                    <span className="text-cyan-400 font-mono font-semibold">
                      Preserved ({activeTempGrants.length} active)
                    </span>
                  </div>
                  {activeTempGrants.length > 0 && (
                    <div className="mt-1 pt-1.5 border-t dark:border-[#272732] border-stone-200 space-y-1">
                      <span className="text-[10px] text-stone-400 dark:text-stone-500 uppercase font-mono block">Active Temporary Grants:</span>
                      {activeTempGrants.map((tg: any) => {
                        const permDef = PERMISSION_REGISTRY.find((p) => p.id === tg.permission);
                        const expDate = new Date(tg.expiresAt).toLocaleString("en-US", {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        });
                        return (
                          <div key={tg.id} className="flex items-center justify-between text-[10px] px-2 py-1 rounded dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200">
                            <span className="text-stone-800 dark:text-stone-200 font-medium">{permDef?.label || tg.permission}</span>
                            <span className="text-cyan-300/80 font-mono">Expires {expDate}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div className="flex items-center justify-between text-stone-500 dark:text-stone-400 pt-1 border-t dark:border-[#272732] border-stone-200">
                    <span>Administrative Branch:</span>
                    <span className="text-stone-700 dark:text-stone-300 font-mono font-semibold">
                      {data.staffBranch?.name || "Platform Operations"} (Unchanged)
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-stone-500 dark:text-stone-400">
                    <span>Branch Ceiling Status:</span>
                    <span className={`font-mono font-semibold ${roleChangeModal.ceilingWarnings.length > 0 ? "text-amber-400" : "text-emerald-400"}`}>
                      {roleChangeModal.ceilingWarnings.length > 0
                        ? `${roleChangeModal.ceilingWarnings.length} restricted by ceiling`
                        : "Fully compliant"}
                    </span>
                  </div>
                </div>

                {/* Ceiling Warnings */}
                {roleChangeModal.ceilingWarnings.length > 0 && (
                  <div className="p-3 bg-amber-950/30 border border-amber-800/50 rounded-xl text-[11px] text-amber-300 space-y-1">
                    <span className="font-bold flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Branch Ceiling Notice</span>
                    </span>
                    <p className="text-amber-200/80">
                      {roleChangeModal.ceilingWarnings.length} gained permission(s) fall outside this branch's ceiling and will remain constrained.
                    </p>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t dark:border-[#272732] border-stone-200">
                <button
                  type="button"
                  onClick={() => setRoleChangeModal(null)}
                  disabled={isChangingRole}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-stone-500 dark:text-stone-400 hover:text-white hover:dark:bg-[#181824] hover:bg-stone-100 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleExecuteRoleChange}
                  disabled={isChangingRole}
                  className={`px-4 py-2 rounded-xl text-xs font-bold text-white transition flex items-center gap-1.5 cursor-pointer shadow-lg ${
                    roleChangeModal.type === "PROMOTE"
                      ? "bg-emerald-600 hover:bg-emerald-500 shadow-emerald-950/40"
                      : "bg-amber-600 hover:bg-amber-500 shadow-amber-950/40"
                  }`}
                >
                  {isChangingRole ? (
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <span>
                      Confirm {roleChangeModal.type === "PROMOTE" ? "Promotion" : "Demotion"}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        {data && (
          <div className="px-6 py-4 border-t dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white flex items-center justify-between gap-3">
            <span className="text-[11px] text-stone-400 dark:text-stone-500 font-mono">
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
