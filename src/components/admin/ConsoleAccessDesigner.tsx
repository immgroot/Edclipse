"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  LayoutDashboard,
  BarChart3,
  BookOpen,
  FolderTree,
  Eye,
  HelpCircle,
  CreditCard,
  Layers,
  Sliders,
  Sparkles,
  Gift,
  Users,
  ShieldAlert,
  LifeBuoy,
  History,
  ShieldCheck,
  Activity,
  Settings,
  Check,
  X,
  RotateCcw,
  Search,
  AlertTriangle,
  AlertCircle,
  ChevronRight,
  ChevronDown,
  Info,
  Lock,
  CheckCircle2,
  ArrowRight,
  Shield,
  Clock,
  Compass,
} from "lucide-react";
import {
  DESIGNER_SECTIONS,
  DesignerSectionMeta,
  DesignerPageMeta,
  DesignerFeatureGroupMeta,
  DesignerActionMeta,
  getAllDesignerPages,
  explainEffectiveAccess,
  EffectiveExplanation,
} from "@/lib/permissions/designer-meta";
import {
  StaffRoleCode3,
  ROLE_METADATA_3_0,
  getAllPrerequisites,
  getDependentPermissions,
  OWNER_ONLY_PERMISSIONS,
} from "@/lib/permissions/registry";
import { ADMIN_NAV_REGISTRY, isNavItemAuthorized } from "@/lib/permissions/navigation";

// Icon mapping helper
const ICON_MAP: Record<string, React.ElementType> = {
  LayoutDashboard,
  BarChart3,
  BookOpen,
  FolderTree,
  Eye,
  HelpCircle,
  CreditCard,
  Layers,
  Sliders,
  Sparkles,
  Gift,
  Users,
  ShieldAlert,
  LifeBuoy,
  History,
  ShieldCheck,
  Activity,
  Settings,
};

function renderIcon(name: string, className = "w-4 h-4") {
  const Comp = ICON_MAP[name] || Shield;
  return <Comp className={className} />;
}

export type DesignerMode = "role" | "staff";

export interface ConsoleAccessDesignerProps {
  mode: DesignerMode;
  // Role Mode Props
  roleCode?: StaffRoleCode3;
  roleName?: string;
  initialRolePermissions?: string[];
  onSaveRole?: (newPermissions: string[]) => Promise<void>;

  // Staff Mode Props
  staffMember?: {
    id: string;
    name: string | null;
    email: string | null;
    role: string;
    staffRole?: { code: string; name: string } | null;
    staffBranch?: { code: string; name: string } | null;
  };
  roleDefaults?: string[];
  initialOverrides?: Array<{ permission: string; effect: "ALLOW" | "DENY"; reason?: string | null }>;
  temporaryGrants?: Array<{ permission: string; expiresAt: string; reason: string }>;
  branchCeiling?: string[];
  onSaveStaff?: (overrides: Array<{ permissionKey: string; effect: "ALLOW" | "DENY" | "DEFAULT"; reason?: string }>) => Promise<void>;

  onBack: () => void;
}

export function ConsoleAccessDesigner({
  mode,
  roleCode = "SUPPORT",
  roleName,
  initialRolePermissions = [],
  onSaveRole,
  staffMember,
  roleDefaults = [],
  initialOverrides = [],
  temporaryGrants = [],
  branchCeiling,
  onSaveStaff,
  onBack,
}: ConsoleAccessDesignerProps) {
  // Navigation & View tabs
  const [activeTab, setActiveTab] = useState<"designer" | "preview" | "diff">("designer");
  const [selectedSectionId, setSelectedSectionId] = useState<string>("support");
  const [selectedPageId, setSelectedPageId] = useState<string>("nav-support");
  const [searchQuery, setSearchQuery] = useState("");

  // Inspect Modal State
  const [inspectingPermissionId, setInspectingPermissionId] = useState<string | null>(null);

  // Unsaved changes confirmation dialog
  const [isConfirmingBack, setIsConfirmingBack] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Dependency auto-enable prompt modal
  const [prereqNotice, setPrereqNotice] = useState<{
    targetPermLabel: string;
    missingLabels: string[];
    onConfirm: () => void;
  } | null>(null);

  // ---------------------------------------------------------------------------
  // ROLE MODE DRAFT STATE
  // ---------------------------------------------------------------------------
  const [draftRolePerms, setDraftRolePerms] = useState<Set<string>>(
    new Set(initialRolePermissions)
  );

  useEffect(() => {
    setDraftRolePerms(new Set(initialRolePermissions));
  }, [initialRolePermissions]);

  // ---------------------------------------------------------------------------
  // STAFF MODE DRAFT STATE (Map of permission -> "ALLOW" | "DENY" | "DEFAULT")
  // ---------------------------------------------------------------------------
  const initialOverridesMap = useMemo(() => {
    const map = new Map<string, "ALLOW" | "DENY">();
    for (const o of initialOverrides) {
      map.set(o.permission, o.effect);
    }
    return map;
  }, [initialOverrides]);

  const [draftStaffOverrides, setDraftStaffOverrides] = useState<Map<string, "ALLOW" | "DENY">>(
    new Map(initialOverridesMap)
  );

  useEffect(() => {
    setDraftStaffOverrides(new Map(initialOverridesMap));
  }, [initialOverridesMap]);

  // Set of defaults
  const roleDefaultsSet = useMemo(() => new Set(roleDefaults), [roleDefaults]);
  const branchCeilingSet = useMemo(
    () => (branchCeiling ? new Set(branchCeiling) : undefined),
    [branchCeiling]
  );

  // Computed Effective Permissions in Staff Mode
  const computedStaffEffectiveSet = useMemo(() => {
    if (mode === "role") return draftRolePerms;

    const effective = new Set<string>();
    const now = new Date();

    // 1. Gather all candidates
    const allCandidatePerms = new Set<string>();
    roleDefaultsSet.forEach((p) => allCandidatePerms.add(p));
    draftStaffOverrides.forEach((effect, p) => {
      if (effect === "ALLOW") allCandidatePerms.add(p);
    });
    temporaryGrants.forEach((g) => {
      if (new Date(g.expiresAt) > now) allCandidatePerms.add(g.permission);
    });

    // 2. Evaluate each candidate
    for (const p of allCandidatePerms) {
      if (OWNER_ONLY_PERMISSIONS.includes(p)) continue;
      if (draftStaffOverrides.get(p) === "DENY") continue;

      let granted = false;
      if (draftStaffOverrides.get(p) === "ALLOW") granted = true;
      else if (temporaryGrants.some((g) => g.permission === p && new Date(g.expiresAt) > now)) granted = true;
      else if (roleDefaultsSet.has(p)) granted = true;

      if (!granted) continue;
      if (branchCeilingSet && !branchCeilingSet.has(p)) continue;

      effective.add(p);
    }

    // 3. Resolve dependencies iteratively
    let changed = true;
    while (changed) {
      changed = false;
      for (const p of Array.from(effective)) {
        const prereqs = getAllPrerequisites(p);
        const hasAll = prereqs.every((pr) => effective.has(pr));
        if (!hasAll) {
          effective.delete(p);
          changed = true;
        }
      }
    }

    return effective;
  }, [mode, draftRolePerms, draftStaffOverrides, roleDefaultsSet, temporaryGrants, branchCeilingSet]);

  // ---------------------------------------------------------------------------
  // DIRTY / UNSAVED STATE COMPUTATION
  // ---------------------------------------------------------------------------
  const roleDiff = useMemo(() => {
    if (mode !== "role") return { added: [], removed: [] };
    const initialSet = new Set(initialRolePermissions);
    const added: string[] = [];
    const removed: string[] = [];

    draftRolePerms.forEach((p) => {
      if (!initialSet.has(p)) added.push(p);
    });
    initialSet.forEach((p) => {
      if (!draftRolePerms.has(p)) removed.push(p);
    });

    return { added, removed };
  }, [mode, draftRolePerms, initialRolePermissions]);

  const staffDiff = useMemo(() => {
    if (mode !== "staff") return [];
    const diff: Array<{
      permissionKey: string;
      prevEffect: "ALLOW" | "DENY" | "DEFAULT";
      newEffect: "ALLOW" | "DENY" | "DEFAULT";
    }> = [];

    const allKeys = new Set([
      ...Array.from(initialOverridesMap.keys()),
      ...Array.from(draftStaffOverrides.keys()),
    ]);

    allKeys.forEach((key) => {
      const prev = initialOverridesMap.get(key) || "DEFAULT";
      const curr = draftStaffOverrides.get(key) || "DEFAULT";
      if (prev !== curr) {
        diff.push({ permissionKey: key, prevEffect: prev, newEffect: curr });
      }
    });

    return diff;
  }, [mode, initialOverridesMap, draftStaffOverrides]);

  const hasUnsavedChanges = mode === "role"
    ? roleDiff.added.length > 0 || roleDiff.removed.length > 0
    : staffDiff.length > 0;

  const unsavedCount = mode === "role"
    ? roleDiff.added.length + roleDiff.removed.length
    : staffDiff.length;

  // Selected Page Meta
  const currentPage = useMemo(() => {
    const allPages = getAllDesignerPages();
    return allPages.find((p) => p.id === selectedPageId) || allPages[0];
  }, [selectedPageId]);

  // ---------------------------------------------------------------------------
  // ACTION HANDLERS: ROLE MODE
  // ---------------------------------------------------------------------------
  const toggleRolePermission = (permissionId: string) => {
    if (roleCode === "FOUNDER") return; // Founder protected

    setDraftRolePerms((prev) => {
      const next = new Set(prev);
      if (next.has(permissionId)) {
        // Disabling: check if other permissions depend on it
        const dependents = getDependentPermissions(permissionId);
        const activeDependents = dependents.filter((d) => next.has(d));
        if (activeDependents.length > 0) {
          // Also disable active dependents to maintain dependency integrity
          activeDependents.forEach((d) => next.delete(d));
        }
        next.delete(permissionId);
      } else {
        // Enabling: check prerequisites
        const prereqs = getAllPrerequisites(permissionId);
        const missing = prereqs.filter((p) => !next.has(p));
        if (missing.length > 0) {
          // Show notice about enabling prerequisites
          const missingLabels = missing.map((p) => {
            const def = getAllDesignerPages()
              .flatMap((pg) => pg.featureGroups.flatMap((fg) => fg.actions))
              .find((a) => a.permissionId === p);
            return def?.label || p;
          });
          const targetLabel = getAllDesignerPages()
            .flatMap((pg) => pg.featureGroups.flatMap((fg) => fg.actions))
            .find((a) => a.permissionId === permissionId)?.label || permissionId;

          setPrereqNotice({
            targetPermLabel: targetLabel,
            missingLabels,
            onConfirm: () => {
              setDraftRolePerms((pSet) => {
                const updated = new Set(pSet);
                missing.forEach((m) => updated.add(m));
                updated.add(permissionId);
                return updated;
              });
              setPrereqNotice(null);
            },
          });
          return prev;
        }
        next.add(permissionId);
      }
      return next;
    });
  };

  // ---------------------------------------------------------------------------
  // ACTION HANDLERS: STAFF MODE (Tri-State: DEFAULT | ALLOW | DENY)
  // ---------------------------------------------------------------------------
  const setStaffOverride = (permissionId: string, effect: "ALLOW" | "DENY" | "DEFAULT") => {
    if (OWNER_ONLY_PERMISSIONS.includes(permissionId)) return;

    setDraftStaffOverrides((prev) => {
      const next = new Map(prev);
      if (effect === "DEFAULT") {
        next.delete(permissionId);
      } else {
        next.set(permissionId, effect);
      }
      return next;
    });
  };

  // Bulk Actions
  const handleBulkPage = (action: "ALLOW_ALL" | "DENY_ALL" | "RESET_ALL") => {
    const pageActions = currentPage.featureGroups.flatMap((fg) => fg.actions);

    if (mode === "role") {
      if (roleCode === "FOUNDER") return;
      setDraftRolePerms((prev) => {
        const next = new Set(prev);
        if (action === "ALLOW_ALL") {
          pageActions.forEach((a) => {
            if (!a.isOwnerOnly) next.add(a.permissionId);
          });
        } else if (action === "DENY_ALL" || action === "RESET_ALL") {
          pageActions.forEach((a) => {
            next.delete(a.permissionId);
          });
        }
        return next;
      });
    } else {
      setDraftStaffOverrides((prev) => {
        const next = new Map(prev);
        if (action === "ALLOW_ALL") {
          pageActions.forEach((a) => {
            if (!a.isOwnerOnly) next.set(a.permissionId, "ALLOW");
          });
        } else if (action === "DENY_ALL") {
          pageActions.forEach((a) => {
            if (!a.isOwnerOnly) next.set(a.permissionId, "DENY");
          });
        } else if (action === "RESET_ALL") {
          pageActions.forEach((a) => {
            next.delete(a.permissionId);
          });
        }
        return next;
      });
    }
  };

  // Save handler
  const handleSave = async () => {
    try {
      setIsSaving(true);
      setSaveError(null);
      setSaveSuccess(null);

      if (mode === "role") {
        if (onSaveRole) {
          await onSaveRole(Array.from(draftRolePerms));
        }
        setSaveSuccess(`Defaults for ${roleName || roleCode} updated successfully.`);
      } else {
        if (onSaveStaff) {
          const payload = staffDiff.map((d) => ({
            permissionKey: d.permissionKey,
            effect: d.newEffect,
            reason: `Configured via Console Access Designer`,
          }));
          await onSaveStaff(payload);
        }
        setSaveSuccess(`Personal access for ${staffMember?.name || staffMember?.email || "Staff"} updated successfully.`);
      }
      setTimeout(() => setSaveSuccess(null), 4000);
    } catch (err: any) {
      setSaveError(err?.message || "Failed to save permissions.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscard = () => {
    if (mode === "role") {
      setDraftRolePerms(new Set(initialRolePermissions));
    } else {
      setDraftStaffOverrides(new Map(initialOverridesMap));
    }
  };

  const handleBackAttempt = () => {
    if (hasUnsavedChanges) {
      setIsConfirmingBack(true);
    } else {
      onBack();
    }
  };

  // Filtered Sections for Search
  const searchFilteredSections = useMemo(() => {
    if (!searchQuery.trim()) return DESIGNER_SECTIONS;
    const q = searchQuery.toLowerCase().trim();

    return DESIGNER_SECTIONS.map((sec) => {
      const filteredPages = sec.pages.map((pg) => {
        const matchingGroups = pg.featureGroups.map((fg) => {
          const matchingActions = fg.actions.filter(
            (a) =>
              a.label.toLowerCase().includes(q) ||
              a.description.toLowerCase().includes(q) ||
              a.permissionId.toLowerCase().includes(q) ||
              (a.contextScope && a.contextScope.toLowerCase().includes(q))
          );
          return { ...fg, actions: matchingActions };
        }).filter((fg) => fg.actions.length > 0);

        const pageMatches =
          pg.title.toLowerCase().includes(q) ||
          pg.description.toLowerCase().includes(q) ||
          matchingGroups.length > 0;

        return { ...pg, featureGroups: matchingGroups, _matches: pageMatches };
      }).filter((pg) => pg.featureGroups.length > 0 || pg._matches);

      return { ...sec, pages: filteredPages };
    }).filter((sec) => sec.pages.length > 0);
  }, [searchQuery]);

  // Evaluate Navigation Status for Page Header Badge
  const currentPageStatus = useMemo(() => {
    const navItem = ADMIN_NAV_REGISTRY.find((n) => n.id === currentPage.id);
    if (!navItem) return "AVAILABLE";

    const simulatedEffective = {
      isSuperAdmin: roleCode === "FOUNDER" || staffMember?.role === "FOUNDER",
      isOwner: roleCode === "FOUNDER" || staffMember?.role === "FOUNDER",
      permissions: Object.fromEntries(
        Array.from(computedStaffEffectiveSet).map((p) => [p, true])
      ),
    };

    if (isNavItemAuthorized(navItem, simulatedEffective as any)) {
      return "AVAILABLE";
    }
    return navItem.visibilityPolicy === "LOCK" ? "LOCKED" : "HIDDEN";
  }, [currentPage, roleCode, staffMember, computedStaffEffectiveSet]);

  return (
    <div className="flex flex-col min-h-[calc(100vh-80px)] bg-zinc-950 text-zinc-100 animate-in fade-in duration-200">
      {/* -------------------------------------------------------------------- */}
      {/* 1. TOP HEADER & WORKSPACE TOOLBAR */}
      {/* -------------------------------------------------------------------- */}
      <header className="sticky top-0 z-30 bg-zinc-950/95 backdrop-blur border-b border-zinc-800/80 px-4 sm:px-6 py-3.5 space-y-3">
        {/* Breadcrumb + Title + Save Actions */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono">
              <button
                type="button"
                onClick={handleBackAttempt}
                className="text-violet-400 hover:text-violet-300 font-semibold cursor-pointer transition flex items-center gap-1"
              >
                ← Staff & Permissions
              </button>
              <span>/</span>
              <span>{mode === "role" ? "Roles & Capabilities" : "Staff Members"}</span>
              <span>/</span>
              <span className="text-zinc-200 font-bold">
                {mode === "role" ? roleName || roleCode : staffMember?.name || staffMember?.email}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <h1 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                <Sliders className="w-5 h-5 text-violet-400" />
                <span>
                  {mode === "role"
                    ? `Editing Role Defaults — ${roleName || roleCode}`
                    : `Editing Personal Access — ${staffMember?.name || staffMember?.email || "Staff"}`}
                </span>
              </h1>

              {mode === "role" ? (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 border border-zinc-700 font-bold">
                  {roleCode}
                </span>
              ) : (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-violet-950/60 text-violet-300 border border-violet-800/40 font-bold">
                  {staffMember?.staffRole?.name || staffMember?.role || "Staff"}
                </span>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 self-start md:self-auto">
            {hasUnsavedChanges && (
              <span className="text-xs font-mono text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 rounded-xl flex items-center gap-1.5 animate-pulse">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>{unsavedCount} Unsaved Change{unsavedCount > 1 ? "s" : ""}</span>
              </span>
            )}

            {hasUnsavedChanges && (
              <button
                type="button"
                onClick={handleDiscard}
                disabled={isSaving}
                className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Discard</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving || !hasUnsavedChanges}
              className="px-4 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition shadow-lg shadow-violet-600/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isSaving ? (
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>{isSaving ? "Saving..." : "Save Changes"}</span>
            </button>
          </div>
        </div>

        {/* Scope Banner */}
        <div
          className={`p-2.5 rounded-xl text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            mode === "role"
              ? "bg-violet-950/20 border border-violet-800/30 text-violet-300"
              : "bg-blue-950/20 border border-blue-800/30 text-blue-300"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Info className="w-4 h-4 shrink-0" />
            <p className="truncate">
              {mode === "role"
                ? `Changes define default capabilities for all ${roleName || roleCode} staff across Edclipse unless individually overridden.`
                : `Changes apply exclusively to ${staffMember?.name || staffMember?.email}. Support role defaults remain untouched.`}
            </p>
          </div>

          {/* Tab Selector */}
          <div className="flex items-center gap-1 shrink-0 bg-zinc-900/80 p-0.5 rounded-lg border border-zinc-800">
            <button
              type="button"
              onClick={() => setActiveTab("designer")}
              className={`px-2.5 py-1 rounded text-xs font-medium transition cursor-pointer ${
                activeTab === "designer"
                  ? "bg-zinc-800 text-white font-semibold"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Designer
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("preview")}
              className={`px-2.5 py-1 rounded text-xs font-medium transition cursor-pointer flex items-center gap-1 ${
                activeTab === "preview"
                  ? "bg-zinc-800 text-white font-semibold"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>Console Preview</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("diff")}
              className={`px-2.5 py-1 rounded text-xs font-medium transition cursor-pointer flex items-center gap-1 ${
                activeTab === "diff"
                  ? "bg-zinc-800 text-white font-semibold"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <span>Diff</span>
              {unsavedCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-amber-500 text-black text-[10px] font-bold flex items-center justify-center">
                  {unsavedCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Success / Error notification */}
        {saveSuccess && (
          <div className="p-3 bg-emerald-950/60 border border-emerald-800 text-emerald-300 text-xs rounded-xl flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{saveSuccess}</span>
          </div>
        )}
        {saveError && (
          <div className="p-3 bg-rose-950/60 border border-rose-800 text-rose-300 text-xs rounded-xl flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{saveError}</span>
          </div>
        )}
      </header>

      {/* -------------------------------------------------------------------- */}
      {/* 2. TAB CONTENT */}
      {/* -------------------------------------------------------------------- */}
      {activeTab === "designer" && (
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
          {/* ---------------------------------------------------------------- */}
          {/* LEFT COLUMN: PAGE NAVIGATOR (~300px) */}
          {/* ---------------------------------------------------------------- */}
          <aside className="w-full md:w-80 lg:w-84 shrink-0 border-r border-zinc-800 bg-zinc-950/60 flex flex-col h-auto md:h-[calc(100vh-175px)] overflow-hidden">
            {/* Search Input */}
            <div className="p-3 border-b border-zinc-800 bg-zinc-900/30">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter pages or capabilities..."
                  className="w-full pl-8 pr-3 py-1.5 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>

            {/* Navigation Sections */}
            <nav className="flex-1 overflow-y-auto p-2 space-y-3">
              {searchFilteredSections.map((sec) => (
                <div key={sec.id} className="space-y-1">
                  <div className="px-2.5 py-1 text-[10px] uppercase tracking-wider font-mono font-bold text-zinc-500 flex items-center justify-between">
                    <span>{sec.title}</span>
                    <span className="text-[9px] text-zinc-600">{sec.pages.length} pages</span>
                  </div>

                  <div className="space-y-0.5">
                    {sec.pages.map((pg) => {
                      const isSelected = selectedPageId === pg.id;
                      const allPageActions = pg.featureGroups.flatMap((fg) => fg.actions);
                      const enabledCount = allPageActions.filter((a) =>
                        computedStaffEffectiveSet.has(a.permissionId)
                      ).length;

                      // Check if page has unsaved changes
                      const pageHasDirty = allPageActions.some((a) => {
                        if (mode === "role") {
                          const wasInit = initialRolePermissions.includes(a.permissionId);
                          const isDraft = draftRolePerms.has(a.permissionId);
                          return wasInit !== isDraft;
                        } else {
                          const prev = initialOverridesMap.get(a.permissionId) || "DEFAULT";
                          const curr = draftStaffOverrides.get(a.permissionId) || "DEFAULT";
                          return prev !== curr;
                        }
                      });

                      return (
                        <button
                          key={pg.id}
                          type="button"
                          onClick={() => {
                            setSelectedSectionId(sec.id);
                            setSelectedPageId(pg.id);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs transition cursor-pointer ${
                            isSelected
                              ? "bg-violet-600/20 text-violet-200 border border-violet-500/40 font-semibold"
                              : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 border border-transparent"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className={isSelected ? "text-violet-400" : "text-zinc-500"}>
                              {renderIcon(pg.iconName, "w-4 h-4")}
                            </span>
                            <span className="truncate">{pg.title}</span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {pageHasDirty && (
                              <span
                                className="w-2 h-2 rounded-full bg-amber-400 animate-pulse"
                                title="Page has unsaved changes"
                              />
                            )}
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                                isSelected
                                  ? "bg-violet-950/80 text-violet-300 border border-violet-800/40"
                                  : "bg-zinc-900 text-zinc-500 border border-zinc-800"
                              }`}
                            >
                              {enabledCount}/{allPageActions.length}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </aside>

          {/* ---------------------------------------------------------------- */}
          {/* RIGHT COLUMN: SELECTED PAGE WORKSPACE */}
          {/* ---------------------------------------------------------------- */}
          <main className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 h-auto md:h-[calc(100vh-175px)]">
            {/* Page Header Card */}
            <div className="p-4 sm:p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-violet-600/20 text-violet-300 border border-violet-500/30 flex items-center justify-center shrink-0">
                    {renderIcon(currentPage.iconName, "w-5 h-5")}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base sm:text-lg font-bold text-white">
                        {currentPage.title}
                      </h2>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 border border-zinc-700">
                        {currentPage.route}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5">{currentPage.description}</p>
                  </div>
                </div>

                {/* Presentation Status Badge */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] text-zinc-400">Navigation:</span>
                  <span
                    className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded border ${
                      currentPageStatus === "AVAILABLE"
                        ? "bg-emerald-950/60 text-emerald-300 border-emerald-800/50"
                        : currentPageStatus === "LOCKED"
                        ? "bg-amber-950/60 text-amber-300 border-amber-800/50"
                        : "bg-zinc-800 text-zinc-400 border-zinc-700"
                    }`}
                  >
                    {currentPageStatus}
                  </span>
                </div>
              </div>

              {/* Bulk Actions Toolbar */}
              <div className="pt-3 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] text-zinc-400 font-mono">
                  {currentPage.featureGroups.flatMap((fg) => fg.actions).length} configurable capabilities on this page
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleBulkPage("ALLOW_ALL")}
                    className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition cursor-pointer"
                  >
                    {mode === "role" ? "Enable All" : "Allow All"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkPage("DENY_ALL")}
                    className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition cursor-pointer"
                  >
                    {mode === "role" ? "Disable All" : "Deny All"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkPage("RESET_ALL")}
                    className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200 text-xs font-medium transition cursor-pointer"
                  >
                    Reset Page
                  </button>
                </div>
              </div>
            </div>

            {/* Feature Groups */}
            <div className="space-y-5">
              {currentPage.featureGroups.map((group) => (
                <div
                  key={group.id}
                  className="rounded-2xl border border-zinc-800 bg-zinc-900/40 overflow-hidden shadow-sm"
                >
                  {/* Group Header */}
                  <div className="px-4 sm:px-5 py-3 border-b border-zinc-800/80 bg-zinc-950/50 flex items-center justify-between">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                        {group.title}
                      </h3>
                      {group.description && (
                        <p className="text-[11px] text-zinc-400 mt-0.5">{group.description}</p>
                      )}
                    </div>
                    <span className="text-[10px] font-mono text-zinc-500">
                      {group.actions.length} action{group.actions.length > 1 ? "s" : ""}
                    </span>
                  </div>

                  {/* Actions List */}
                  <div className="divide-y divide-zinc-800/60">
                    {group.actions.map((action) => {
                      const isOwnerOnly = action.isOwnerOnly || OWNER_ONLY_PERMISSIONS.includes(action.permissionId);
                      const isRoleAllowed = draftRolePerms.has(action.permissionId);
                      const currentOverride = draftStaffOverrides.get(action.permissionId) || "DEFAULT";
                      const effectiveActive = computedStaffEffectiveSet.has(action.permissionId);

                      // Prerequisite status
                      const prereqs = getAllPrerequisites(action.permissionId);
                      const missingPrereqs = prereqs.filter((p) => !computedStaffEffectiveSet.has(p));
                      const hasMissingPrereqs = missingPrereqs.length > 0;

                      return (
                        <div
                          key={action.permissionId}
                          className="p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 hover:bg-zinc-900/30 transition"
                        >
                          {/* Left Details */}
                          <div className="space-y-1.5 min-w-0 flex-1 max-w-2xl">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-white">
                                {action.label}
                              </span>

                              {/* Sensitivity Badge */}
                              <span
                                className={`text-[9px] font-mono uppercase font-bold px-1.5 py-0.2 rounded border ${
                                  action.sensitivity === "CRITICAL"
                                    ? "bg-rose-950/80 text-rose-300 border-rose-800/50"
                                    : action.sensitivity === "SENSITIVE"
                                    ? "bg-amber-950/80 text-amber-300 border-amber-800/50"
                                    : "bg-zinc-800 text-zinc-400 border-zinc-700"
                                }`}
                              >
                                {action.sensitivity}
                              </span>

                              {/* Context Scope Tag if applicable */}
                              {action.contextScope && (
                                <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-indigo-950/60 text-indigo-300 border border-indigo-800/40">
                                  {action.contextScope}
                                </span>
                              )}

                              {/* Owner-Only Tag */}
                              {isOwnerOnly && (
                                <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-300 border border-amber-500/30 flex items-center gap-1 font-bold">
                                  <Lock className="w-2.5 h-2.5" />
                                  <span>Platform Owner Only</span>
                                </span>
                              )}
                            </div>

                            <p className="text-xs text-zinc-400 leading-relaxed">
                              {action.description}
                            </p>

                            <div className="flex flex-wrap items-center gap-3 text-[11px] pt-1">
                              {/* Technical Code */}
                              <span className="text-zinc-500 font-mono text-[10px]">
                                {action.permissionId}
                              </span>

                              {/* Dependency info */}
                              {hasMissingPrereqs && (
                                <span className="text-amber-400 flex items-center gap-1 text-[11px]">
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                  <span>Requires missing prerequisite(s)</span>
                                </span>
                              )}

                              {/* Inspect Explanation Trigger */}
                              <button
                                type="button"
                                onClick={() => setInspectingPermissionId(action.permissionId)}
                                className="text-violet-400 hover:text-violet-300 font-medium text-[11px] underline cursor-pointer"
                              >
                                Explain Access
                              </button>
                            </div>
                          </div>

                          {/* Right Controls */}
                          <div className="shrink-0 flex items-center gap-3">
                            {mode === "role" ? (
                              /* ROLE MODE CONTROL: Toggle Switch */
                              isOwnerOnly || roleCode === "FOUNDER" ? (
                                <span className="text-xs font-mono text-zinc-500 italic">
                                  {roleCode === "FOUNDER" ? "Inherent Root Access" : "Owner Locked"}
                                </span>
                              ) : (
                                <label className="relative inline-flex items-center cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={isRoleAllowed}
                                    onChange={() => toggleRolePermission(action.permissionId)}
                                    className="sr-only peer"
                                  />
                                  <div className="w-11 h-6 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-violet-600"></div>
                                  <span className="ml-2 text-xs font-mono text-zinc-300 min-w-[50px]">
                                    {isRoleAllowed ? "Granted" : "Denied"}
                                  </span>
                                </label>
                              )
                            ) : (
                              /* STAFF MODE CONTROL: Tri-State Segmented Control (DEFAULT | ALLOW | DENY) */
                              isOwnerOnly ? (
                                <span className="text-xs font-mono text-zinc-500 italic">
                                  Owner Locked
                                </span>
                              ) : (
                                <div className="flex items-center gap-1 bg-zinc-950 p-1 rounded-xl border border-zinc-800">
                                  {/* DEFAULT Button */}
                                  <button
                                    type="button"
                                    onClick={() => setStaffOverride(action.permissionId, "DEFAULT")}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-mono transition cursor-pointer ${
                                      currentOverride === "DEFAULT"
                                        ? "bg-zinc-800 text-zinc-200 font-bold border border-zinc-700 shadow-sm"
                                        : "text-zinc-500 hover:text-zinc-300"
                                    }`}
                                    title={`Inherit upstream: ${roleDefaultsSet.has(action.permissionId) ? "Granted by Role" : "Denied by Role"}`}
                                  >
                                    DEFAULT
                                  </button>

                                  {/* ALLOW Button */}
                                  <button
                                    type="button"
                                    onClick={() => setStaffOverride(action.permissionId, "ALLOW")}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-mono transition cursor-pointer ${
                                      currentOverride === "ALLOW"
                                        ? "bg-emerald-600 text-white font-bold shadow-sm shadow-emerald-950"
                                        : "text-zinc-500 hover:text-emerald-400"
                                    }`}
                                  >
                                    ALLOW
                                  </button>

                                  {/* DENY Button */}
                                  <button
                                    type="button"
                                    onClick={() => setStaffOverride(action.permissionId, "DENY")}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-mono transition cursor-pointer ${
                                      currentOverride === "DENY"
                                        ? "bg-rose-600 text-white font-bold shadow-sm shadow-rose-950"
                                        : "text-zinc-500 hover:text-rose-400"
                                    }`}
                                  >
                                    DENY
                                  </button>
                                </div>
                              )
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </main>
        </div>
      )}

      {/* -------------------------------------------------------------------- */}
      {/* 3. CONSOLE PREVIEW TAB */}
      {/* -------------------------------------------------------------------- */}
      {activeTab === "preview" && (
        <div className="flex-1 p-4 sm:p-6 max-w-5xl mx-auto w-full space-y-6">
          <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex items-start gap-3">
            <Compass className="w-5 h-5 text-violet-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-white">Console Navigation Experience Preview</h3>
              <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                This preview renders exactly how the Admin Console sidebar appears to{" "}
                <span className="font-semibold text-zinc-200">
                  {mode === "role" ? `all ${roleName || roleCode} staff` : staffMember?.name || staffMember?.email}
                </span>{" "}
                under current effective permissions. Hidden pages are omitted; locked pages are disabled.
              </p>
            </div>
          </div>

          {/* Render All Navigation Sections in Preview */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {DESIGNER_SECTIONS.map((sec) => (
              <div key={sec.id} className="p-4 rounded-2xl bg-zinc-900/40 border border-zinc-800 space-y-3">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                  <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-zinc-200">
                    {renderIcon(sec.iconName, "w-4 h-4 text-violet-400")}
                    <span>{sec.title}</span>
                  </div>
                  <span className="text-[10px] font-mono text-zinc-500">{sec.pages.length} pages</span>
                </div>

                <div className="space-y-2">
                  {sec.pages.map((pg) => {
                    const navItem = ADMIN_NAV_REGISTRY.find((n) => n.id === pg.id);
                    const simulatedEffective = {
                      isSuperAdmin: roleCode === "FOUNDER" || staffMember?.role === "FOUNDER",
                      isOwner: roleCode === "FOUNDER" || staffMember?.role === "FOUNDER",
                      permissions: Object.fromEntries(
                        Array.from(computedStaffEffectiveSet).map((p) => [p, true])
                      ),
                    };

                    const isAuth = navItem ? isNavItemAuthorized(navItem, simulatedEffective as any) : true;
                    const status = isAuth ? "AVAILABLE" : navItem?.visibilityPolicy === "LOCK" ? "LOCKED" : "HIDDEN";

                    if (status === "HIDDEN") {
                      return (
                        <div
                          key={pg.id}
                          className="p-2.5 rounded-xl border border-dashed border-zinc-800 text-zinc-600 text-xs flex items-center justify-between"
                        >
                          <div className="flex items-center gap-2">
                            {renderIcon(pg.iconName, "w-3.5 h-3.5 text-zinc-700")}
                            <span className="line-through">{pg.title}</span>
                          </div>
                          <span className="text-[10px] font-mono uppercase text-zinc-600">Hidden</span>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={pg.id}
                        className={`p-3 rounded-xl border text-xs space-y-2 ${
                          status === "AVAILABLE"
                            ? "bg-zinc-900 border-zinc-700/80 text-zinc-200"
                            : "bg-zinc-950 border-amber-900/40 text-zinc-400 opacity-75"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 font-medium">
                            {renderIcon(
                              pg.iconName,
                              `w-4 h-4 ${status === "AVAILABLE" ? "text-violet-400" : "text-amber-500"}`
                            )}
                            <span>{pg.title}</span>
                          </div>
                          <span
                            className={`text-[9px] font-mono uppercase px-1.5 py-0.2 rounded font-bold ${
                              status === "AVAILABLE"
                                ? "bg-emerald-950 text-emerald-400 border border-emerald-800"
                                : "bg-amber-950 text-amber-400 border border-amber-800"
                            }`}
                          >
                            {status}
                          </span>
                        </div>

                        {/* Capabilities preview */}
                        <div className="pt-2 border-t border-zinc-800/80 space-y-1 text-[11px]">
                          {pg.featureGroups.flatMap((fg) => fg.actions).slice(0, 4).map((a) => {
                            const isAllowed = computedStaffEffectiveSet.has(a.permissionId);
                            return (
                              <div
                                key={a.permissionId}
                                className={`flex items-center gap-1.5 ${
                                  isAllowed ? "text-emerald-400" : "text-zinc-500"
                                }`}
                              >
                                {isAllowed ? (
                                  <Check className="w-3 h-3 shrink-0" />
                                ) : (
                                  <X className="w-3 h-3 shrink-0 text-zinc-600" />
                                )}
                                <span className="truncate">{a.label}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* -------------------------------------------------------------------- */}
      {/* 4. CHANGES / DIFF TAB */}
      {/* -------------------------------------------------------------------- */}
      {activeTab === "diff" && (
        <div className="flex-1 p-4 sm:p-6 max-w-3xl mx-auto w-full space-y-6">
          <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex items-start gap-3">
            <History className="w-5 h-5 text-violet-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-white">Pending Staged Changes Diff</h3>
              <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                Review all staged modifications before saving. Nothing is persisted to the authoritative server
                until you click Save Changes.
              </p>
            </div>
          </div>

          {!hasUnsavedChanges ? (
            <div className="py-16 text-center text-xs text-zinc-500 font-mono">
              Zero unsaved changes. All configurations are currently in sync with server defaults.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4 space-y-3">
                <div className="text-xs font-bold text-white flex items-center justify-between border-b border-zinc-800 pb-2">
                  <span>Modifications ({unsavedCount})</span>
                  <span className="text-[10px] font-mono text-zinc-400">
                    {mode === "role" ? `Affects role: ${roleCode}` : `Affects person: ${staffMember?.name || staffMember?.email}`}
                  </span>
                </div>

                <div className="space-y-2">
                  {mode === "role" ? (
                    <>
                      {roleDiff.added.map((pId) => (
                        <div
                          key={pId}
                          className="p-2.5 rounded-xl bg-emerald-950/20 border border-emerald-800/40 text-xs flex items-center justify-between"
                        >
                          <div className="flex items-center gap-2 text-emerald-300">
                            <span className="font-bold font-mono">+ Granted:</span>
                            <span>{pId}</span>
                          </div>
                          <span className="text-[10px] font-mono text-emerald-400">ENABLED</span>
                        </div>
                      ))}
                      {roleDiff.removed.map((pId) => (
                        <div
                          key={pId}
                          className="p-2.5 rounded-xl bg-rose-950/20 border border-rose-800/40 text-xs flex items-center justify-between"
                        >
                          <div className="flex items-center gap-2 text-rose-300">
                            <span className="font-bold font-mono">- Revoked:</span>
                            <span>{pId}</span>
                          </div>
                          <span className="text-[10px] font-mono text-rose-400">DISABLED</span>
                        </div>
                      ))}
                    </>
                  ) : (
                    staffDiff.map((d) => (
                      <div
                        key={d.permissionKey}
                        className={`p-2.5 rounded-xl border text-xs flex items-center justify-between ${
                          d.newEffect === "ALLOW"
                            ? "bg-emerald-950/20 border-emerald-800/40 text-emerald-300"
                            : d.newEffect === "DENY"
                            ? "bg-rose-950/20 border-rose-800/40 text-rose-300"
                            : "bg-zinc-900 border-zinc-800 text-zinc-300"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-zinc-400">{d.permissionKey}</span>
                        </div>
                        <div className="flex items-center gap-2 font-mono text-[11px]">
                          <span className="text-zinc-500">{d.prevEffect}</span>
                          <span>→</span>
                          <span
                            className={`font-bold ${
                              d.newEffect === "ALLOW"
                                ? "text-emerald-400"
                                : d.newEffect === "DENY"
                                ? "text-rose-400"
                                : "text-zinc-300"
                            }`}
                          >
                            {d.newEffect}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleDiscard}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold cursor-pointer"
                >
                  Discard Changes
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold shadow-lg shadow-violet-600/20 cursor-pointer"
                >
                  {isSaving ? "Saving..." : "Confirm & Save Changes"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* -------------------------------------------------------------------- */}
      {/* 5. MODAL: EFFECTIVE ACCESS EXPLANATION INSPECTOR */}
      {/* -------------------------------------------------------------------- */}
      {inspectingPermissionId && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => setInspectingPermissionId(null)}
        >
          <div
            className="w-full max-w-lg bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const explanation = explainEffectiveAccess(inspectingPermissionId, {
                roleCode: mode === "role" ? roleCode : staffMember?.staffRole?.code || staffMember?.role || "SUPPORT",
                roleDefaults: roleDefaultsSet,
                personalOverride: draftStaffOverrides.get(inspectingPermissionId) || "DEFAULT",
                temporaryGrants,
                branchCeiling: branchCeilingSet,
                branchName: staffMember?.staffBranch?.name,
                isSuperAdmin: roleCode === "FOUNDER" || staffMember?.role === "FOUNDER",
                allEffectiveSet: computedStaffEffectiveSet,
              });

              return (
                <>
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-5 h-5 text-violet-400" />
                      <div>
                        <h4 className="text-sm font-bold text-white">{explanation.label}</h4>
                        <span className="text-[10px] font-mono text-zinc-500">
                          {explanation.permissionId}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInspectingPermissionId(null)}
                      className="text-zinc-500 hover:text-zinc-300 p-1"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="p-3 bg-zinc-900 rounded-xl space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-400">Role Default:</span>
                        <span className="font-mono font-semibold">
                          {explanation.roleDefault ? "ALLOW" : "DENY"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-400">Personal Override:</span>
                        <span
                          className={`font-mono font-semibold ${
                            explanation.personalOverride === "ALLOW"
                              ? "text-emerald-400"
                              : explanation.personalOverride === "DENY"
                              ? "text-rose-400"
                              : "text-zinc-400"
                          }`}
                        >
                          {explanation.personalOverride}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-400">Temporary Permission:</span>
                        <span className="font-mono">
                          {explanation.temporaryGrant?.active
                            ? `Active (Expires ${new Date(explanation.temporaryGrant.expiresAt!).toLocaleDateString()})`
                            : "None"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-400">Prerequisites Status:</span>
                        <span
                          className={`font-mono font-semibold ${
                            explanation.allPrerequisitesSatisfied
                              ? "text-emerald-400"
                              : "text-amber-400"
                          }`}
                        >
                          {explanation.allPrerequisitesSatisfied ? "SATISFIED" : "MISSING"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-400">Branch Ceiling:</span>
                        <span
                          className={`font-mono font-semibold ${
                            explanation.branchCeilingPermitted
                              ? "text-emerald-400"
                              : "text-rose-400"
                          }`}
                        >
                          {explanation.branchCeilingPermitted ? "PERMITTED" : "RESTRICTED"}
                        </span>
                      </div>
                    </div>

                    {/* Final Effective Access Banner */}
                    <div
                      className={`p-3.5 rounded-xl border flex items-center justify-between ${
                        explanation.effectiveAccess
                          ? "bg-emerald-950/40 border-emerald-800 text-emerald-200"
                          : "bg-zinc-900 border-zinc-800 text-zinc-300"
                      }`}
                    >
                      <div className="space-y-0.5">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 block">
                          Final Effective Access
                        </span>
                        <span className="text-base font-bold font-mono">
                          {explanation.effectiveAccess ? "ALLOWED" : "DENIED"}
                        </span>
                      </div>
                      {explanation.effectiveAccess ? (
                        <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                      ) : (
                        <Lock className="w-6 h-6 text-zinc-500" />
                      )}
                    </div>

                    {/* Plain-English Reason */}
                    <div className="p-3 bg-zinc-900/60 border border-zinc-800/80 rounded-xl space-y-1">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 block">
                        Reason / Justification
                      </span>
                      <p className="text-xs text-zinc-300 leading-relaxed">
                        {explanation.reason}
                      </p>
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={() => setInspectingPermissionId(null)}
                      className="px-4 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold cursor-pointer"
                    >
                      Close Inspector
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* -------------------------------------------------------------------- */}
      {/* 6. MODAL: PREREQUISITE AUTO-ENABLE NOTICE */}
      {/* -------------------------------------------------------------------- */}
      {prereqNotice && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
        >
          <div className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl p-5 space-y-4">
            <div className="flex items-center gap-2.5 text-amber-400">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h4 className="text-sm font-bold text-white">Missing Required Prerequisites</h4>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              Enabling <span className="font-semibold text-white">"{prereqNotice.targetPermLabel}"</span>{" "}
              requires the following prerequisite capability(ies) to be active:
            </p>

            <ul className="p-3 bg-zinc-900 rounded-xl text-xs space-y-1 text-zinc-200 list-disc list-inside">
              {prereqNotice.missingLabels.map((lbl, idx) => (
                <li key={idx} className="font-medium text-amber-300">
                  {lbl}
                </li>
              ))}
            </ul>

            <p className="text-[11px] text-zinc-400">
              Would you like to automatically enable the required prerequisite(s) now?
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setPrereqNotice(null)}
                className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={prereqNotice.onConfirm}
                className="px-4 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
              >
                Enable Prerequisites
              </button>
            </div>
          </div>
        </div>
      )}

      {/* -------------------------------------------------------------------- */}
      {/* 7. MODAL: UNSAVED CHANGES GUARD */}
      {/* -------------------------------------------------------------------- */}
      {isConfirmingBack && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-amber-400">
              <AlertCircle className="w-5 h-5" />
              <h4 className="text-sm font-bold text-white">Unsaved Changes</h4>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              You have {unsavedCount} unsaved change{unsavedCount > 1 ? "s" : ""} in the Console Access Designer.
              Navigating away now will discard all staged modifications.
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setIsConfirmingBack(false)}
                className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold cursor-pointer"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsConfirmingBack(false);
                  onBack();
                }}
                className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                Discard & Leave
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
