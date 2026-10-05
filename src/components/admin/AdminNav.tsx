"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  BookOpen,
  FolderTree,
  BarChart3,
  Settings,
  Eye,
  LogOut,
  Layers,
  Menu,
  X,
  ShieldAlert,
  Users,
  CreditCard,
  Sparkles,
  Gift,
  HelpCircle,
  Sliders,
  LifeBuoy,
  Activity,
  Compass,
  Search,
  History,
  Building2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  UserCheck,
  ChevronDown,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { SessionUser } from "@/lib/types";
import { EdclipseLogo } from "@/components/brand/EdclipseLogo";
import {
  AdminWorkspace,
  getAuthorizedNavigation,
  EvaluatedNavSection,
  EvaluatedNavItem,
} from "@/lib/permissions/navigation";
import {
  ROLE_METADATA_3_0,
  DEFAULT_ROLE_PERMISSIONS_3_0,
} from "@/lib/permissions/registry";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  BarChart3,
  BookOpen,
  FolderTree,
  Compass,
  Eye,
  HelpCircle,
  CreditCard,
  Layers,
  Sliders,
  Sparkles,
  Gift,
  Users,
  ShieldAlert,
  ShieldCheck,
  LifeBuoy,
  History,
  Activity,
  Settings,
};


interface AdminNavProps {
  user: SessionUser | null;
  effectivePermissions?: {
    userId?: string;
    isSuperAdmin: boolean;
    isPlatformStaff: boolean;
    permissions: Record<string, boolean>;
    role: string | null;
    branch?: string | null;
    team?: string | null;
    details?: Record<string, any>;
    authorizedWorkspaces?: AdminWorkspace[];
  } | null;
}

export function AdminNav({ user, effectivePermissions }: AdminNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Owner Console Workspace Filter: "ALL" | "PLATFORM" | "BILLING" | "SUPPORT"
  const [workspace, setWorkspace] = useState<string>("ALL");

  // Preview as Role state (stored in sessionStorage for safety)
  const [previewRole, setPreviewRole] = useState<string | null>(null);

  // Staff availability status: "AVAILABLE" | "BUSY" | "AWAY" | "OFFLINE"
  const [availability, setAvailability] = useState<string>("AVAILABLE");
  const [isUpdatingAvailability, setIsUpdatingAvailability] = useState(false);

  const isSuperAdmin = Boolean(effectivePermissions?.isSuperAdmin ?? (user?.role === "SUPER_ADMIN" || user?.role === "FOUNDER"));

  useEffect(() => {
    // Load preview role from session storage if set
    if (typeof window !== "undefined") {
      const stored = sessionStorage.getItem("edclipse_preview_role");
      if (stored) setPreviewRole(stored);
    }
  }, []);

  const handleSetPreviewRole = (role: string | null) => {
    if (typeof window !== "undefined") {
      if (role) {
        sessionStorage.setItem("edclipse_preview_role", role);
        setPreviewRole(role);
      } else {
        sessionStorage.removeItem("edclipse_preview_role");
        setPreviewRole(null);
      }
    }
  };

  const handleUpdateAvailability = async (newStatus: string) => {
    try {
      setIsUpdatingAvailability(true);
      setAvailability(newStatus);
      await fetch("/api/admin/support/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
    } catch (e) {
      console.error("Failed to update availability:", e);
    } finally {
      setIsUpdatingAvailability(false);
    }
  };

  const handleLogout = async () => {
    try {
      setIsLoggingOut(true);
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } catch {
      setIsLoggingOut(false);
    }
  };

  // Effective role and permissions for preview or active session
  const activeRole = previewRole || effectivePermissions?.role || user?.role || null;
  const isSuper = !previewRole && (effectivePermissions?.isSuperAdmin ?? (user?.role === "SUPER_ADMIN" || user?.role === "FOUNDER"));

  // Build effective permissions object
  let permissionsMap: Record<string, boolean> = { ...(effectivePermissions?.permissions || {}) };

  // If previewing a role, populate default role permissions for the previewed role
  if (previewRole && (DEFAULT_ROLE_PERMISSIONS_3_0 as any)[previewRole]) {
    permissionsMap = {};
    for (const perm of (DEFAULT_ROLE_PERMISSIONS_3_0 as any)[previewRole]) {
      permissionsMap[perm] = true;
    }
  }

  const effectiveObj = {
    userId: effectivePermissions?.userId || user?.userId || "",
    role: activeRole,
    branch: effectivePermissions?.branch || null,
    team: effectivePermissions?.team || null,
    isSuperAdmin: isSuper || activeRole === "FOUNDER",
    isPlatformStaff: effectivePermissions?.isPlatformStaff ?? true,
    staffStatus: "ACTIVE",
    permissions: permissionsMap,
    details: effectivePermissions?.details || {},
    evaluatedAt: new Date().toISOString(),
  };

  // Authorized workspaces
  const authorizedWorkspaces = effectivePermissions?.authorizedWorkspaces || (isSuperAdmin ? ["ALL", "PLATFORM", "BILLING", "SUPPORT"] : ["ALL"]);

  // Dynamically evaluated navigation sections (excludes HIDDEN items)
  const navSections = getAuthorizedNavigation(effectiveObj as any, workspace as AdminWorkspace);

  return (
    <>
      {/* Mobile Top Header */}
      <div className="md:hidden flex items-center justify-between p-3.5 bg-zinc-950 border-b border-zinc-800 text-zinc-100 z-40">
        <Link href="/admin" className="flex items-center gap-2">
          <EdclipseLogo size="sm" subtitle="ADMIN" />
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("open-admin-command-palette"))}
            className="p-1.5 text-zinc-400 hover:text-zinc-100 rounded-lg hover:bg-zinc-800 cursor-pointer"
            aria-label="Search Command Palette"
          >
            <Search className="w-5 h-5" />
          </button>
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="p-1.5 text-zinc-400 hover:text-zinc-100 rounded-lg hover:bg-zinc-800 cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Sidebar: Fixed 100dvh Viewport Shell (Bug #3 Resolution) */}
      <aside
        className={`w-64 md:w-72 bg-zinc-950 border-r border-zinc-800/80 md:sticky md:top-0 md:h-screen md:max-h-screen flex flex-col justify-between h-full md:h-[100dvh] md:max-h-[100dvh] shrink-0 select-none z-30 transition-all ${
          mobileOpen
            ? "fixed inset-0 z-50 flex bg-zinc-950"
            : "hidden md:flex"
        }`}
      >
        {/* Top Header & Console Switcher */}
        <div className="p-4 border-b border-zinc-800/80 shrink-0 space-y-3">
          <div className="flex items-center justify-between">
            <Link href="/admin" className="flex items-center gap-2.5">
              <EdclipseLogo size="md" subtitle="ADMIN CONSOLE" />
            </Link>
            {mobileOpen && (
              <button
                onClick={() => setMobileOpen(false)}
                className="p-1 text-zinc-400 hover:text-zinc-100 rounded-lg hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Console Workspace Switcher (filtered by user authorization) */}
          {authorizedWorkspaces.length > 1 && (
            <div className="flex items-center gap-1 p-1 bg-zinc-900/90 rounded-lg border border-zinc-800/90 text-[11px] font-semibold">
              {authorizedWorkspaces.includes("ALL") && (
                <button
                  type="button"
                  onClick={() => setWorkspace("ALL")}
                  className={`flex-1 py-1 rounded text-center transition-colors cursor-pointer ${
                    workspace === "ALL"
                      ? "bg-violet-600 text-white shadow-xs"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Unified
                </button>
              )}
              {authorizedWorkspaces.includes("PLATFORM") && (
                <button
                  type="button"
                  onClick={() => setWorkspace("PLATFORM")}
                  className={`flex-1 py-1 rounded text-center transition-colors cursor-pointer ${
                    workspace === "PLATFORM"
                      ? "bg-violet-600 text-white shadow-xs"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Platform
                </button>
              )}
              {authorizedWorkspaces.includes("BILLING") && (
                <button
                  type="button"
                  onClick={() => setWorkspace("BILLING")}
                  className={`flex-1 py-1 rounded text-center transition-colors cursor-pointer ${
                    workspace === "BILLING"
                      ? "bg-emerald-600 text-white shadow-xs"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Billing
                </button>
              )}
              {authorizedWorkspaces.includes("SUPPORT") && (
                <button
                  type="button"
                  onClick={() => setWorkspace("SUPPORT")}
                  className={`flex-1 py-1 rounded text-center transition-colors cursor-pointer ${
                    workspace === "SUPPORT"
                      ? "bg-cyan-600 text-white shadow-xs"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Support
                </button>
              )}
            </div>
          )}

          {/* Preview as Role Banner (Safe UI Preview) */}
          {previewRole && (
            <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-lg flex items-center justify-between text-xs text-amber-300">
              <div className="flex items-center gap-1.5 font-medium truncate">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">Preview: {previewRole}</span>
              </div>
              <button
                type="button"
                onClick={() => handleSetPreviewRole(null)}
                className="text-[10px] uppercase font-bold text-amber-400 hover:underline shrink-0 ml-1 cursor-pointer"
              >
                Exit
              </button>
            </div>
          )}

          {/* Quick Search Trigger (⌘K) */}
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("open-admin-command-palette"))}
            className="w-full flex items-center justify-between px-3 py-1.5 text-xs text-zinc-400 bg-zinc-900/70 hover:bg-zinc-800/80 border border-zinc-800/90 rounded-lg transition-colors cursor-pointer group"
          >
            <div className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-zinc-500 group-hover:text-zinc-300" />
              <span>Command Palette...</span>
            </div>
            <kbd className="px-1.5 py-0.5 text-[10px] font-mono text-zinc-500 bg-zinc-800 rounded border border-zinc-700">
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Scrollable Navigation List (Internal Viewport Scroll) */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          <nav className="space-y-4">
            {navSections.map((section) => (
              <div key={section.title} className="space-y-1">
                <div className="px-2 pt-1 pb-1 text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-500 flex items-center justify-between">
                  <span>{section.title}</span>
                  {section.workspace !== "ALL" && (
                    <span className="text-[9px] px-1 py-0.2 rounded bg-zinc-900 text-zinc-400 border border-zinc-800">
                      {section.workspace}
                    </span>
                  )}
                </div>
                {section.items.map((item) => {
                  const Icon = ICON_MAP[item.iconName] || LayoutDashboard;
                  const isActive = item.exact
                    ? pathname === item.href
                    : pathname.startsWith(item.href);

                  if (item.status === "LOCKED") {
                    return (
                      <div
                        key={item.href}
                        title={item.lockReason || "Locked: You do not have permission to access this module."}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-500 bg-zinc-900/30 border border-zinc-800/40 opacity-60 cursor-not-allowed select-none"
                      >
                        <div className="flex items-center gap-2.5 truncate">
                          <Icon className="w-4 h-4 shrink-0 text-zinc-600" />
                          <span className="truncate">{item.label}</span>
                        </div>
                        <Lock className="w-3.5 h-3.5 text-zinc-500 shrink-0 ml-1" />
                      </div>
                    );
                  }

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        isActive
                          ? "bg-violet-600/20 text-violet-300 border border-violet-500/30 shadow-xs"
                          : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/80"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        {/* Anchored Bottom Actions (Never Scrolls Away - Bug #3 Fix) */}
        <div className="p-3 border-t border-zinc-800/80 space-y-2 bg-zinc-950 shrink-0">
          {/* Staff Availability Quick Status Indicator */}
          <div className="flex items-center justify-between px-2 py-1.5 bg-zinc-900/70 border border-zinc-800/80 rounded-lg text-xs">
            <div className="flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  availability === "AVAILABLE"
                    ? "bg-emerald-400 ring-2 ring-emerald-500/20"
                    : availability === "BUSY"
                    ? "bg-amber-400 ring-2 ring-amber-500/20"
                    : availability === "AWAY"
                    ? "bg-orange-400 ring-2 ring-orange-500/20"
                    : "bg-zinc-500"
                }`}
              />
              <span className="text-zinc-300 font-medium capitalize text-[11px]">
                {availability.toLowerCase()}
              </span>
            </div>
            <select
              aria-label="Staff availability status"
              value={availability}
              onChange={(e) => handleUpdateAvailability(e.target.value)}
              disabled={isUpdatingAvailability}
              className="bg-transparent text-[11px] text-zinc-400 hover:text-zinc-200 border-none outline-hidden cursor-pointer"
            >
              <option value="AVAILABLE" className="bg-zinc-900 text-zinc-200">Available</option>
              <option value="BUSY" className="bg-zinc-900 text-zinc-200">Busy</option>
              <option value="AWAY" className="bg-zinc-900 text-zinc-200">Away</option>
              <option value="OFFLINE" className="bg-zinc-900 text-zinc-200">Offline</option>
            </select>
          </div>

          {/* User profile card & Owner Security */}
          <div className="px-2 py-1 flex items-center justify-between text-xs">
            <div className="truncate">
              <div className="font-semibold text-zinc-200 text-xs truncate">
                {user?.name || user?.email || "Platform Staff"}
              </div>
              <div className="text-[10px] text-zinc-400 truncate" title={(ROLE_METADATA_3_0 as any)[activeRole || ""]?.name || activeRole || "Staff Member"}>
                {(ROLE_METADATA_3_0 as any)[activeRole || ""]?.name || activeRole || "Staff Member"}
              </div>
            </div>
            {isSuperAdmin && (
              <Link
                href="/admin/claim-owner"
                title="Super Admin Security Settings"
                className="p-1 text-amber-400 hover:text-amber-300 hover:bg-amber-500/10 rounded-md transition-colors"
              >
                <ShieldAlert className="w-4 h-4" />
              </Link>
            )}
          </div>

          {/* Site Link & Logout Button */}
          <div className="flex items-center gap-1.5 pt-1">
            <Link
              href="/"
              target="_blank"
              className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 rounded-lg transition-colors border border-zinc-800/60"
            >
              <Eye className="w-3.5 h-3.5 text-violet-400" />
              <span>View Site</span>
            </Link>

            <button
              onClick={handleLogout}
              disabled={isLoggingOut}
              className="flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded-lg transition-colors border border-rose-500/20 disabled:opacity-50 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
