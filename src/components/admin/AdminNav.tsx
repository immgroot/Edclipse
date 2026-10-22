"use client";

import React, { useState } from "react";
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
  Lock,
  ShieldCheck,
} from "lucide-react";
import { SessionUser } from "@/lib/types";
import { EdclipseLogo } from "@/components/brand/EdclipseLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Button, Badge, getButtonClassName } from "@/components/ui";
import {
  AdminWorkspace,
  getAuthorizedNavigation40,
  getAuthorizedWorkspaces40,
  EvaluatedNavSection,
  EvaluatedNavItem,
} from "@/lib/permissions/navigation";
import { ROLE_DEFAULT_CAPABILITIES_4_0 } from "@/lib/permissions/capability-registry-4-0";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";
import { SimulationBanner } from "./LockedControl";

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
  effectivePermissions?: any;
}

export function AdminNav({ user, effectivePermissions }: AdminNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Admin Workspace Filter: "ALL" | "PLATFORM" | "BILLING" | "SUPPORT"
  const [workspace, setWorkspace] = useState<AdminWorkspace>("ALL");

  // Staff availability status
  const [availability, setAvailability] = useState<string>("AVAILABLE");
  const [isUpdatingAvailability, setIsUpdatingAvailability] = useState(false);

  const {
    capabilities: activeCapabilities,
    presentations: activePresentations,
    isOwner,
    previewState,
  } = useAdminPermissions();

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

  // Determine capabilities to evaluate (Simulation vs Active Session)
  let effectiveCapabilities: Record<string, boolean> = activeCapabilities || {};
  let effectiveIsOwner = isOwner;

  if (previewState.isPreview && previewState.previewRole) {
    effectiveIsOwner = previewState.previewRole === "FOUNDER";
    const roleDefaults = ROLE_DEFAULT_CAPABILITIES_4_0[previewState.previewRole] || [];
    effectiveCapabilities = {};
    for (const cap of roleDefaults) {
      effectiveCapabilities[cap] = true;
    }
  }

  // Authorized Workspaces under 4.0
  const authorizedWorkspaces = getAuthorizedWorkspaces40({
    isOwner: effectiveIsOwner,
    capabilities: effectiveCapabilities,
  });

  // Dynamically evaluated navigation sections (excludes HIDDEN items)
  const navSections = getAuthorizedNavigation40(
    {
      isOwner: effectiveIsOwner,
      capabilities: effectiveCapabilities,
      presentations: activePresentations,
    },
    workspace
  );

  const activeRoleName = previewState.isPreview
    ? `Simulating: ${previewState.previewStaffName || previewState.previewRole}`
    : user?.role?.replace(/_/g, " ") || "Platform Staff";

  return (
    <>
      {/* Mobile Top Header */}
      <div className="md:hidden flex items-center justify-between p-3.5 dark:bg-[#12121a] bg-white border-b dark:border-[#272732] border-stone-200 text-stone-900 dark:text-stone-100 z-40">
        <Link href="/admin" className="flex items-center gap-2">
          <EdclipseLogo size="sm" subtitle="ADMIN" />
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle size="sm" />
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

      {/* Sidebar: Fixed 100dvh Viewport Shell */}
      <aside
        className={`w-64 md:w-72 dark:bg-[#12121a] bg-white border-r dark:border-[#272732] border-stone-200 md:sticky md:top-0 md:h-screen md:max-h-screen flex flex-col justify-between h-full md:h-[100dvh] md:max-h-[100dvh] shrink-0 select-none z-30 transition-all ${
          mobileOpen
            ? "fixed inset-0 z-50 flex dark:bg-[#12121a] bg-white"
            : "hidden md:flex"
        }`}
      >
        {/* Top Header & Console Switcher */}
        <div className="p-4 border-b dark:border-[#272732] border-stone-200 shrink-0 space-y-3">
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

          {/* Console Workspace Switcher */}
          {authorizedWorkspaces.length > 1 && (
            <div className="flex items-center gap-1 p-1 dark:bg-[#181824] bg-stone-100 rounded-lg border dark:border-[#272732] border-stone-200 text-[11px] font-semibold">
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

          {/* Quick Search Trigger (⌘K) */}
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("open-admin-command-palette"))}
            className="w-full flex items-center justify-between px-3 py-1.5 text-xs text-stone-600 dark:text-stone-400 dark:bg-[#181824] bg-stone-100 hover:bg-stone-200 dark:hover:bg-[#1e1e2d] border dark:border-[#272732] border-stone-200 rounded-lg transition-colors cursor-pointer group"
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

        {/* Scrollable Navigation List */}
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

                  // LOCKED NAVIGATION ITEM (Visible, Dimmed, Lock Icon, Tooltip, Non-navigable)
                  if (item.status === "LOCKED") {
                    return (
                      <div
                        key={item.href}
                        title={item.lockReason || "Locked: You do not have permission to access this module."}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium text-stone-400 dark:text-stone-500 dark:bg-[#181824]/40 bg-stone-100/60 border dark:border-[#272732]/60 border-stone-200/60 opacity-60 cursor-not-allowed select-none group"
                        aria-disabled="true"
                        aria-label={`${item.label} — locked`}
                      >
                        <div className="flex items-center gap-2.5 truncate">
                          <Icon className="w-4 h-4 shrink-0 text-zinc-600" />
                          <span className="truncate">{item.label}</span>
                        </div>
                        <Lock className="w-3.5 h-3.5 text-zinc-500 shrink-0 ml-1" />
                      </div>
                    );
                  }

                  // AVAILABLE NAVIGATION ITEM (Normal click)
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        isActive
                          ? "dark:bg-violet-950/40 bg-violet-50 text-violet-700 dark:text-violet-300 border-l-2 border-violet-600 dark:border-violet-500 font-semibold shadow-xs"
                          : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-[#181824]"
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

        {/* Anchored Bottom Actions */}
        <div className="p-3 border-t dark:border-[#272732] border-stone-200 space-y-2 dark:bg-[#12121a] bg-white shrink-0">
          {/* Staff Availability Quick Status Indicator */}
          <div className="flex items-center justify-between px-2 py-1.5 dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 rounded-lg text-xs">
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
              <span className="text-stone-700 dark:text-stone-300 font-medium capitalize text-[11px]">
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
            <div className="truncate space-y-1">
              <div className="font-semibold text-stone-900 dark:text-stone-100 text-xs truncate">
                {user?.name || user?.email || "Platform Staff"}
              </div>
              <div className="truncate">
                <Badge variant={isOwner ? "elite" : "brand"} size="sm">
                  {activeRoleName}
                </Badge>
              </div>
            </div>
            {isOwner && (
              <Link
                href="/admin/claim-owner"
                title="Founder Security Settings"
                className="p-1 text-amber-500 hover:text-amber-400 hover:bg-amber-500/10 rounded-md transition-colors"
              >
                <ShieldAlert className="w-4 h-4" />
              </Link>
            )}
          </div>

          {/* Appearance Theme Switcher */}
          <div className="flex items-center justify-between px-2.5 py-1.5 dark:bg-[#181824] bg-stone-100 rounded-xl border dark:border-[#272732] border-stone-200">
            <span className="text-[10px] font-mono font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider">Appearance</span>
            <ThemeToggle size="sm" />
          </div>

          {/* Site Link & Logout Button */}
          <div className="flex items-center gap-1.5 pt-1">
            <Link
              href="/"
              target="_blank"
              className={getButtonClassName({
                variant: "secondary",
                size: "sm",
                className: "flex-1 text-[11px] gap-1.5",
              })}
            >
              <Eye className="w-3.5 h-3.5 text-violet-400 shrink-0" />
              <span>View Site</span>
            </Link>

            <Button
              variant="destructive"
              size="sm"
              onClick={handleLogout}
              isLoading={isLoggingOut}
              leftIcon={<LogOut className="w-3.5 h-3.5" />}
              className="text-[11px]"
            >
              Sign Out
            </Button>
          </div>
        </div>
      </aside>
    </>
  );
}
