"use client";

import React, { useState, useMemo } from "react";
import {
  X,
  Shield,
  AlertTriangle,
  CheckCircle2,
  Lock,
  ChevronDown,
  ChevronUp,
  Search,
  Check,
  LifeBuoy,
  BookOpen,
  Users,
  CreditCard,
  Layers,
  ShieldCheck,
  Key,
  Info,
} from "lucide-react";
import { FRIENDLY_PERMISSION_CATEGORIES, FriendlyPermissionCategory } from "@/lib/permissions/friendly-sections";
import { PERMISSION_REGISTRY, PermissionDefinition, OWNER_ONLY_PERMISSIONS } from "@/lib/permissions/registry";

interface BranchCeilingModalProps {
  branch: {
    id: string;
    code: string;
    name: string;
    description?: string;
    ceiling: string[];
    activeStaffCount?: number;
  };
  isOwner: boolean;
  onClose: () => void;
  onUpdated: (newCeiling: string[]) => void;
}

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  support: <LifeBuoy className="w-4 h-4 text-sky-400" />,
  courses: <BookOpen className="w-4 h-4 text-indigo-400" />,
  users: <Users className="w-4 h-4 text-emerald-400" />,
  finance: <CreditCard className="w-4 h-4 text-amber-400" />,
  orders: <Layers className="w-4 h-4 text-purple-400" />,
  memberships: <CreditCard className="w-4 h-4 text-amber-400" />,
  staff: <ShieldCheck className="w-4 h-4 text-rose-400" />,
  security: <Lock className="w-4 h-4 text-cyan-400" />,
  staff_security: <ShieldCheck className="w-4 h-4 text-rose-400" />,
  approvals: <CheckCircle2 className="w-4 h-4 text-emerald-400" />,
  owner_only: <Key className="w-4 h-4 text-amber-500" />,
};

export function BranchCeilingModal({
  branch,
  isOwner,
  onClose,
  onUpdated,
}: BranchCeilingModalProps) {
  const initialCeilingSet = useMemo(() => new Set(branch.ceiling || []), [branch.ceiling]);
  const [selectedPermissions, setSelectedPermissions] = useState<Set<string>>(
    () => new Set(branch.ceiling || [])
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showRemovalWarning, setShowRemovalWarning] = useState(false);

  // We only present the 8 delegatable categories (exclude owner_only)
  const categories = useMemo(() => {
    return FRIENDLY_PERMISSION_CATEGORIES.filter((c) => c.id !== "owner_only");
  }, []);

  // Filtered categories based on search
  const filteredCategories = useMemo(() => {
    if (!searchQuery.trim()) return categories;
    const q = searchQuery.toLowerCase().trim();

    return categories
      .map((cat) => {
        const matchingPerms = cat.permissionIds.filter((pId) => {
          const perm = PERMISSION_REGISTRY.find((p) => p.id === pId);
          if (!perm) return false;
          return (
            perm.id.toLowerCase().includes(q) ||
            perm.label.toLowerCase().includes(q) ||
            perm.description.toLowerCase().includes(q)
          );
        });
        return {
          ...cat,
          permissionIds: matchingPerms,
        };
      })
      .filter((cat) => cat.permissionIds.length > 0);
  }, [categories, searchQuery]);

  // Compute permissions being removed
  const removedPermissions = useMemo(() => {
    const removed: string[] = [];
    initialCeilingSet.forEach((pId) => {
      if (!selectedPermissions.has(pId)) {
        removed.push(pId);
      }
    });
    return removed;
  }, [initialCeilingSet, selectedPermissions]);

  const togglePermission = (pId: string) => {
    if (!isOwner) return;
    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      if (next.has(pId)) {
        next.delete(pId);
      } else {
        next.add(pId);
      }
      return next;
    });
  };

  const selectAllCategory = (cat: FriendlyPermissionCategory) => {
    if (!isOwner) return;
    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      cat.permissionIds.forEach((pId) => next.add(pId));
      return next;
    });
  };

  const clearAllCategory = (cat: FriendlyPermissionCategory) => {
    if (!isOwner) return;
    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      cat.permissionIds.forEach((pId) => next.delete(pId));
      return next;
    });
  };

  const toggleCategoryCollapse = (catId: string) => {
    setCollapsedCategories((prev) => ({
      ...prev,
      [catId]: !prev[catId],
    }));
  };

  const expandAll = () => setCollapsedCategories({});
  const collapseAll = () => {
    const all: Record<string, boolean> = {};
    categories.forEach((c) => (all[c.id] = true));
    setCollapsedCategories(all);
  };

  const handleSaveAttempt = () => {
    if (!isOwner) return;
    if (removedPermissions.length > 0) {
      setShowRemovalWarning(true);
    } else {
      executeSave();
    }
  };

  const executeSave = async () => {
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const ceilingArray = Array.from(selectedPermissions).filter(
        (p) => !OWNER_ONLY_PERMISSIONS.includes(p)
      );

      const res = await fetch("/api/admin/staff/branches", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchCode: branch.code,
          ceiling: ceilingArray,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update branch ceiling");
      }

      onUpdated(ceilingArray);
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || "An unexpected error occurred");
      setShowRemovalWarning(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalAllowed = selectedPermissions.size;
  const totalPossible = categories.reduce((sum, c) => sum + c.permissionIds.length, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-4xl max-h-[90vh] flex flex-col dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b dark:border-[#272732] border-stone-200 flex items-center justify-between dark:bg-[#12121a] bg-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-950/60 border border-violet-800/50 flex items-center justify-center text-violet-300">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white">Edit Branch Ceiling</h2>
                <span className="font-mono text-xs px-2 py-0.5 rounded dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-300 text-stone-700 dark:text-stone-300 font-semibold">
                  {branch.code}
                </span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-violet-950/50 text-violet-300 border border-violet-800/40 font-mono">
                  {totalAllowed} of {totalPossible} allowed
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                Maximum security boundary for all roles and staff inside the <strong className="text-stone-800 dark:text-stone-200">{branch.name}</strong> branch.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-stone-500 dark:text-stone-400 hover:text-white rounded-lg hover:dark:bg-[#181824] hover:bg-stone-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Plain-English Definition Banner */}
        <div className="p-4 bg-violet-950/20 border-b border-violet-900/30 text-xs space-y-1.5 text-stone-700 dark:text-stone-300">
          <div className="flex items-center gap-2 font-semibold text-violet-300">
            <Info className="w-4 h-4 text-violet-400 shrink-0" />
            <span>Understanding Branch Ceilings</span>
          </div>
          <ul className="list-disc list-inside space-y-1 text-stone-500 dark:text-stone-400 pl-1 text-[11px] leading-relaxed">
            <li>
              <strong className="text-stone-800 dark:text-stone-200">Absolute Maximum:</strong> A branch ceiling defines the absolute maximum permissions anyone in this branch can ever have.
            </li>
            <li>
              <strong className="text-stone-800 dark:text-stone-200">Strict Enforcement:</strong> Even if a role default or individual grant includes a permission, if it is toggled OFF here, it will be strictly <span className="text-rose-400 font-semibold">BLOCKED</span>.
            </li>
            <li>
              <strong className="text-stone-800 dark:text-stone-200">Owner Authority:</strong> Only the Platform Owner (Super Admin) can modify branch ceilings.
            </li>
          </ul>
          {!isOwner && (
            <div className="mt-2 p-2 rounded-lg bg-amber-950/40 border border-amber-800/40 text-amber-300 text-[11px] flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>You are viewing in read-only mode. Only the Platform Owner can modify branch ceilings.</span>
            </div>
          )}
        </div>

        {/* Toolbar: Search + Global Expand/Collapse */}
        <div className="px-6 py-3 border-b dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-stone-50/20 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-stone-400 dark:text-stone-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search permissions by name, key, or purpose..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={expandAll}
              className="px-2.5 py-1 text-[11px] font-medium text-stone-500 dark:text-stone-400 hover:text-white dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 rounded-md border dark:border-[#272732] border-stone-200 transition-colors"
            >
              Expand All
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="px-2.5 py-1 text-[11px] font-medium text-stone-500 dark:text-stone-400 hover:text-white dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 rounded-md border dark:border-[#272732] border-stone-200 transition-colors"
            >
              Collapse All
            </button>
          </div>
        </div>

        {/* Error message */}
        {errorMsg && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-rose-950/40 border border-rose-800/50 text-xs text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Body: 8 Collapsible Friendly Categories */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4 divide-y dark:divide-[#272732] divide-stone-200/40">
          {filteredCategories.map((cat) => {
            const isCollapsed = Boolean(collapsedCategories[cat.id]);
            const allowedInCategory = cat.permissionIds.filter((pId) => selectedPermissions.has(pId)).length;
            const totalInCategory = cat.permissionIds.length;
            const allSelected = allowedInCategory === totalInCategory && totalInCategory > 0;
            const noneSelected = allowedInCategory === 0;

            return (
              <div key={cat.id} className="pt-4 first:pt-0 space-y-2">
                {/* Category Header */}
                <div className="flex items-center justify-between p-3 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200/70 hover:dark:border-[#272732] hover:border-stone-300 transition-all">
                  <button
                    type="button"
                    onClick={() => toggleCategoryCollapse(cat.id)}
                    className="flex items-center gap-3 text-left flex-1 cursor-pointer"
                  >
                    <div className="p-1.5 rounded-lg dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-300">
                      {CATEGORY_ICONS[cat.id] || <Shield className="w-4 h-4 text-violet-400" />}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">{cat.name}</span>
                        <span
                          className={`text-[10px] font-mono px-2 py-0.2 rounded-full border ${
                            allSelected
                              ? "bg-emerald-950/60 text-emerald-300 border-emerald-800/50"
                              : noneSelected
                              ? "dark:bg-[#181824] bg-stone-100 text-stone-400 dark:text-stone-500 dark:border-[#272732] border-stone-300"
                              : "bg-amber-950/60 text-amber-300 border-amber-800/50"
                          }`}
                        >
                          {allowedInCategory} of {totalInCategory} allowed
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">{cat.description}</p>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 pl-3">
                    {isOwner && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => selectAllCategory(cat)}
                          className="px-2 py-0.5 text-[10px] font-medium text-stone-500 dark:text-stone-400 hover:text-emerald-300 hover:bg-emerald-950/40 rounded transition-colors"
                        >
                          Allow All
                        </button>
                        <span className="text-zinc-700 text-xs">|</span>
                        <button
                          type="button"
                          onClick={() => clearAllCategory(cat)}
                          className="px-2 py-0.5 text-[10px] font-medium text-stone-500 dark:text-stone-400 hover:text-rose-300 hover:bg-rose-950/40 rounded transition-colors"
                        >
                          Block All
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleCategoryCollapse(cat.id)}
                      className="p-1 text-stone-500 dark:text-stone-400 hover:text-white rounded"
                    >
                      {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Category Permissions List */}
                {!isCollapsed && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pl-2">
                    {cat.permissionIds.map((pId) => {
                      const perm = PERMISSION_REGISTRY.find((p) => p.id === pId);
                      if (!perm) return null;
                      const isAllowed = selectedPermissions.has(pId);

                      return (
                        <div
                          key={perm.id}
                          onClick={() => isOwner && togglePermission(perm.id)}
                          className={`p-3 rounded-xl border transition-all flex items-start justify-between gap-3 ${
                            isAllowed
                              ? "bg-emerald-950/20 border-emerald-900/40 hover:border-emerald-700/50"
                              : "dark:bg-[#12121a] bg-white dark:border-[#272732] border-stone-200 opacity-60 hover:opacity-100"
                          } ${isOwner ? "cursor-pointer" : "cursor-default"}`}
                        >
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-stone-900 dark:text-white leading-tight">
                                {perm.label}
                              </span>
                              {perm.riskLevel === "HIGH_RISK" && (
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-rose-950 text-rose-300 border border-rose-800/60 font-mono uppercase">
                                  High Risk
                                </span>
                              )}
                              {perm.riskLevel === "SENSITIVE" && (
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-800/60 font-mono uppercase">
                                  Sensitive
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug">
                              {perm.description}
                            </p>
                            <span className="font-mono text-[10px] text-stone-400 dark:text-stone-500 block truncate">
                              {perm.id}
                            </span>
                          </div>

                          {/* Toggle Switch */}
                          <button
                            type="button"
                            disabled={!isOwner}
                            onClick={(e) => {
                              e.stopPropagation();
                              togglePermission(perm.id);
                            }}
                            className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 mt-0.5 relative ${
                              isAllowed ? "bg-emerald-600" : "dark:bg-[#181824] bg-stone-100"
                            } ${!isOwner ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
                          >
                            <div
                              className={`w-4 h-4 rounded-full bg-white transition-transform ${
                                isAllowed ? "translate-x-5" : "translate-x-0"
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Removal Warning Modal / Confirmation Overlay */}
        {showRemovalWarning && (
          <div className="absolute inset-0 z-20 bg-black/85 backdrop-blur-sm p-6 flex items-center justify-center animate-fade-in">
            <div className="w-full max-w-lg dark:bg-[#181824] bg-stone-50 border border-amber-500/50 rounded-2xl p-6 shadow-2xl space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-950/60 border border-amber-700/50 flex items-center justify-center text-amber-400 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Confirm Ceiling Restriction</h3>
                  <p className="text-xs text-amber-300/90 mt-1 leading-relaxed">
                    You are removing <strong>{removedPermissions.length}</strong> permission(s) from the{" "}
                    <strong>{branch.name}</strong> ceiling.
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-900/40 text-xs text-stone-700 dark:text-stone-300 space-y-1.5">
                <p className="font-semibold text-amber-300 text-[11px]">
                  Immediate Impact Warning:
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
                  Removing these permissions will immediately revoke them from all staff in this branch,
                  even if their role normally includes them.
                </p>
                <div className="max-h-28 overflow-y-auto pt-1 font-mono text-[10px] text-amber-200/80 space-y-0.5">
                  {removedPermissions.map((pId) => (
                    <div key={pId} className="flex items-center gap-1.5">
                      <span className="text-rose-400">✕</span>
                      <span>{pId}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRemovalWarning(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-[#181824] transition-colors"
                >
                  Cancel & Review
                </button>
                <button
                  type="button"
                  onClick={executeSave}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white transition-all flex items-center gap-1.5 shadow-lg shadow-amber-950/40"
                >
                  {isSubmitting ? (
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Yes, Apply Ceiling Changes</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-6 py-4 border-t dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white flex items-center justify-between">
          <div className="text-xs text-stone-500 dark:text-stone-400">
            {removedPermissions.length > 0 && (
              <span className="text-amber-400 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{removedPermissions.length} permission(s) will be revoked from this branch.</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-stone-500 dark:text-stone-400 hover:text-white hover:dark:bg-[#181824] hover:bg-stone-100 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveAttempt}
              disabled={isSubmitting || !isOwner}
              className={`px-5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-lg ${
                isOwner
                  ? "bg-violet-600 hover:bg-violet-500 text-white shadow-violet-950/40 cursor-pointer"
                  : "dark:bg-[#181824] bg-stone-100 text-stone-400 dark:text-stone-500 cursor-not-allowed border dark:border-[#272732] border-stone-300"
              }`}
            >
              {isSubmitting ? (
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Save Branch Ceiling</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
