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

  const navItems = [
    { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
    { href: "/admin/courses", label: "Courses", icon: BookOpen },
    { href: "/admin/users", label: "Users & Access", icon: Users },
    { href: "/admin/platform-team", label: "Staff & Permissions", icon: ShieldAlert },
    { href: "/admin/support", label: "Support Desk", icon: HelpCircle },
    { href: "/admin/features", label: "Feature Controls", icon: Sliders },
    { href: "/admin/offers", label: "Offers & Promos", icon: Sparkles },
    { href: "/admin/rewards", label: "Rewards & Loyalty", icon: Gift },
    { href: "/admin/payments", label: "Payments", icon: CreditCard },
    { href: "/admin/content", label: "Content Manager", icon: FolderTree },
    { href: "/admin/progress", label: "Student Progress", icon: BarChart3 },
    { href: "/admin/faq", label: "FAQ / Help Center", icon: HelpCircle },
    { href: "/admin/settings", label: "Settings", icon: Settings },
  ];

  return (
    <>
      {/* Mobile Top Header */}
      <div className="md:hidden flex items-center justify-between p-4 bg-zinc-950 border-b border-zinc-800">
        <Link href="/admin" className="flex items-center gap-2">
          <EdclipseLogo size="sm" subtitle="ADMIN" />
        </Link>
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="p-1.5 text-zinc-400 hover:text-zinc-100 rounded-lg hover:bg-zinc-900"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Sidebar (Desktop permanent, Mobile collapsible) */}
      <aside
        className={`w-64 bg-zinc-950 border-r border-zinc-800 flex flex-col justify-between shrink-0 transition-all z-30 ${
          mobileOpen ? "block border-b md:border-b-0" : "hidden md:flex"
        }`}
      >
        {/* Top Header */}
        <div className="p-6">
          <Link href="/admin" className="flex items-center gap-3 group">
            <EdclipseLogo size="md" subtitle="ADMIN CONSOLE" />
          </Link>

          {/* Navigation Links */}
          <nav className="mt-8 space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = item.exact
                ? pathname === item.href
                : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors ${
                    isActive
                      ? "bg-amber-500/10 text-amber-300 border border-amber-500/20 shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/80"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Actions */}
        <div className="p-4 border-t border-zinc-800/80 space-y-2 bg-zinc-950/60">
          <Link
            href="/admin/claim-owner"
            className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-amber-300 hover:text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 rounded-lg transition-colors border border-amber-500/30"
          >
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Super Admin Security</span>
          </Link>

          <Link
            href="/"
            className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 rounded-lg transition-colors"
          >
            <Eye className="w-4 h-4 text-violet-400" />
            <span>View Student Site</span>
          </Link>

          <button
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-zinc-400 hover:text-rose-400 hover:bg-zinc-900 rounded-lg transition-colors disabled:opacity-50 text-left"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
}
