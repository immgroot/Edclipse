"use client";

import React from "react";
import Link from "next/link";
import { User, Shield, Wallet, Award, Sparkles } from "lucide-react";

export type AccountTabId = "overview" | "security" | "wallet" | "rewards" | "memberships";

export interface AccountNavProps {
  activeTab: AccountTabId;
  className?: string;
}

interface AccountNavItem {
  id: AccountTabId;
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ACCOUNT_NAV_ITEMS: AccountNavItem[] = [
  {
    id: "overview",
    label: "Overview",
    href: "/account",
    icon: User,
  },
  {
    id: "security",
    label: "Security & Sessions",
    href: "/account/security",
    icon: Shield,
  },
  {
    id: "wallet",
    label: "Digital Wallet",
    href: "/wallet",
    icon: Wallet,
  },
  {
    id: "rewards",
    label: "Rewards Hub",
    href: "/rewards",
    icon: Award,
  },
  {
    id: "memberships",
    label: "Memberships",
    href: "/subscribe",
    icon: Sparkles,
  },
];

export function AccountNav({ activeTab, className = "" }: AccountNavProps) {
  return (
    <nav
      aria-label="Account navigation"
      className={`flex items-center gap-1.5 bg-stone-200/80 dark:bg-stone-900/80 p-1 rounded-xl border border-stone-300 dark:border-stone-800 text-xs font-medium max-w-full overflow-x-auto no-scrollbar select-none ${className}`.trim()}
    >
      {ACCOUNT_NAV_ITEMS.map((item) => {
        const isActive = activeTab === item.id;
        const Icon = item.icon;

        if (isActive) {
          return (
            <span
              key={item.id}
              aria-current="page"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-stone-800 text-violet-700 dark:text-violet-300 font-semibold shadow-xs border border-violet-500/20 dark:border-violet-500/30 whitespace-nowrap cursor-default"
            >
              <Icon className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
              <span>{item.label}</span>
            </span>
          );
        }

        return (
          <Link
            key={item.id}
            href={item.href}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100 hover:bg-stone-300/40 dark:hover:bg-zinc-800/50 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 rounded-lg"
          >
            <Icon className="w-3.5 h-3.5 text-stone-400 dark:text-zinc-500 shrink-0" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
