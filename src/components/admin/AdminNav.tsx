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
} from "lucide-react";
import { SessionUser } from "@/lib/types";
import { EdclipseLogo } from "@/components/brand/EdclipseLogo";

export function AdminNav({ user }: { user: SessionUser | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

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

  const navSections = [
    {
      title: "Overview",
      items: [
        { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
        { href: "/admin/progress", label: "Student Progress", icon: BarChart3 },
      ],
    },
    {
      title: "Learning Content",
      items: [
        { href: "/admin/courses", label: "Courses", icon: BookOpen },
        { href: "/admin/content", label: "Curriculum Content", icon: FolderTree },
        { href: "/admin/tracks", label: "Specialized Tracks", icon: Compass },
        { href: "/admin/homepage", label: "Homepage Editor", icon: Eye },
        { href: "/admin/faq", label: "FAQ / Help Center", icon: HelpCircle },
      ],
    },
    {
      title: "Commerce & Access",
      items: [
        { href: "/admin/membership-tiers", label: "Membership Tiers", icon: Layers },
        { href: "/admin/access-matrix", label: "Access Matrix", icon: Sliders },
        { href: "/admin/payments", label: "Orders & Payments", icon: CreditCard },
        { href: "/admin/offers", label: "Offers & Promos", icon: Sparkles },
        { href: "/admin/rewards", label: "Rewards & Loyalty", icon: Gift },
      ],
    },
    {
      title: "Users & Safety",
      items: [
        { href: "/admin/users", label: "Users & Access", icon: Users },
        { href: "/admin/trial-reviews", label: "Trial Security Queue", icon: ShieldAlert },
        { href: "/admin/platform-team", label: "Staff & Permissions", icon: ShieldAlert },
        { href: "/admin/features", label: "Feature Controls", icon: Sliders },
      ],
    },
    {
      title: "Support & System",
      items: [
        { href: "/admin/support", label: "Support Desk", icon: LifeBuoy },
        { href: "/admin/audit", label: "Audit Log & History", icon: History },
        { href: "/admin/health", label: "Platform Health Center", icon: Activity },
        { href: "/admin/settings", label: "Platform Settings", icon: Settings },
      ],
    },
  ];

  return (
    <>
      {/* Mobile Top Header */}
      <div className="md:hidden flex items-center justify-between p-4 bg-white dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800">
        <Link href="/admin" className="flex items-center gap-2">
          <EdclipseLogo size="sm" subtitle="ADMIN" />
        </Link>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("open-admin-command-palette"))}
            className="p-1.5 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
            aria-label="Search Command Palette"
          >
            <Search className="w-5 h-5" />
          </button>
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="p-1.5 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Sidebar (Desktop permanent, Mobile collapsible) */}
      <aside
        className={`w-64 bg-white dark:bg-zinc-950 border-r border-zinc-200 dark:border-zinc-800 md:sticky md:top-0 md:h-screen md:max-h-screen flex flex-col justify-between shrink-0 transition-all z-30 shadow-xs ${
          mobileOpen ? "block border-b md:border-b-0" : "hidden md:flex"
        }`}
      >
        {/* Top Header */}
        <div className="p-5 flex-1 overflow-y-auto no-scrollbar">
          <Link href="/admin" className="flex items-center gap-3 group pb-4 border-b border-zinc-200 dark:border-zinc-800/80">
            <EdclipseLogo size="md" subtitle="ADMIN CONSOLE" />
          </Link>

          {/* Quick Search Trigger (⌘K) */}
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("open-admin-command-palette"))}
            className="mt-3 w-full flex items-center justify-between px-3 py-2 text-xs text-zinc-400 bg-zinc-900/80 hover:bg-zinc-800/80 border border-zinc-800 rounded-xl transition-colors cursor-pointer group"
          >
            <div className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-zinc-500 group-hover:text-zinc-300" />
              <span>Quick Search...</span>
            </div>
            <kbd className="px-1.5 py-0.5 text-[10px] font-mono text-zinc-500 bg-zinc-800 rounded border border-zinc-700">
              ⌘K
            </kbd>
          </button>

          {/* Navigation Links Grouped by Section */}
          <nav className="mt-4 space-y-4">
            {navSections.map((section) => (
              <div key={section.title} className="space-y-1">
                <div className="px-3 pt-1 pb-1 text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                  {section.title}
                </div>
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = item.exact
                    ? pathname === item.href
                    : pathname.startsWith(item.href);

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                        isActive
                          ? "bg-violet-50 text-violet-700 border border-violet-200 shadow-xs dark:bg-violet-600/15 dark:text-violet-300 dark:border-violet-500/30"
                          : "text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-900/80"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        {/* Bottom Actions */}
        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800/80 space-y-2 bg-zinc-50/50 dark:bg-zinc-950/60">
          <Link
            href="/admin/claim-owner"
            className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-amber-700 hover:text-amber-800 bg-amber-50 hover:bg-amber-100 dark:text-amber-300 dark:hover:text-amber-200 dark:bg-amber-500/10 dark:hover:bg-amber-500/20 rounded-xl transition-colors border border-amber-200 dark:border-amber-500/30"
          >
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Super Admin Security</span>
          </Link>

          <div className="flex items-center justify-between gap-2 px-1">
            <Link
              href="/"
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 rounded-xl transition-colors"
            >
              <Eye className="w-4 h-4 text-violet-400" />
              <span>View Site</span>
            </Link>
          </div>

          <button
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-zinc-600 hover:text-rose-600 hover:bg-rose-50 dark:text-zinc-400 dark:hover:text-rose-400 dark:hover:bg-zinc-900 rounded-xl transition-colors disabled:opacity-50 text-left cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
}
