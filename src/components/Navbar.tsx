"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  Bookmark,
  FileText,
  Shield,
  LogOut,
  Menu,
  X,
  Layers,
  User,
  Wallet,
  HelpCircle,
  Zap,
  Clock,
  Compass,
} from "lucide-react";
import { SessionUser, isPlatformStaffRole } from "@/lib/types";
import { EdclipseLogo } from "@/components/brand/EdclipseLogo";
import { NotificationCenter } from "@/components/notifications/NotificationCenter";
import { PromotionalPopup } from "@/components/notifications/PromotionalPopup";
import { formatMoney } from "@/lib/payments/regional";
import { useSession } from "@/components/auth/SessionContext";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { usePlatformStateSync } from "@/lib/state-sync";

interface NavbarProps {
  user?: SessionUser | null;
}

export function Navbar({ user: propUser }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user: contextUser, setUser: setContextUser } = useSession();
  const { isFeatureEnabled } = useSiteSettings();
  const user = propUser !== undefined ? (propUser ?? contextUser) : contextUser;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [walletBalanceMinor, setWalletBalanceMinor] = useState<number | null>(null);
  const [walletCurrency, setWalletCurrency] = useState<string | null>(null);
  const [hasActiveMembership, setHasActiveMembership] = useState<boolean | null>(null);
  const [daysRemaining, setDaysRemaining] = useState<number>(0);
  const [creditBalance, setCreditBalance] = useState<number | null>(
    (user as any)?.freeCourseAllowanceRemaining ?? (user as any)?.freeCourseAllowance?.remaining ?? null
  );

  const isSubscriptionsEnabled = isFeatureEnabled("feature.subscriptions", true);
  const isBookmarksEnabled = isFeatureEnabled("feature.bookmarks", true);
  const isNotesEnabled = isFeatureEnabled("feature.notes", true);
  const isWalletEnabled = isFeatureEnabled("feature.wallet", true);

  const loadWallet = React.useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch("/api/wallet", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.walletBalanceMinor === "number") {
          setWalletBalanceMinor(data.walletBalanceMinor);
        }
        if (typeof data.currency === "string" && data.currency.trim()) {
          setWalletCurrency(data.currency.trim().toUpperCase());
        }
        if (typeof data.hasActiveMembership === "boolean") {
          setHasActiveMembership(data.hasActiveMembership);
        }
        if (typeof data.freeCourseAllowanceRemaining === "number") {
          setCreditBalance(data.freeCourseAllowanceRemaining);
        }
        if (typeof data.daysRemaining === "number") {
          setDaysRemaining(data.daysRemaining);
        }
      }
    } catch {
      // ignore
    }
  }, [user]);

  React.useEffect(() => {
    loadWallet();
  }, [loadWallet]);

  // Reactive state synchronization: updates wallet balance and membership across tabs instantly
  usePlatformStateSync((_event) => {
    loadWallet();
  });

  const handleLogout = async () => {
    try {
      setIsLoggingOut(true);
      await fetch("/api/auth/logout", { method: "POST" });
      setContextUser(null);
      router.push("/login");
      router.refresh();
    } catch {
      setIsLoggingOut(false);
    }
  };

  const fallbackCurrency =
    (user as any)?.walletCurrency ||
    ((user as any)?.pricingRegion === "PK"
      ? "PKR"
      : (user as any)?.pricingRegion === "IN"
      ? "INR"
      : "USD");
  const effectiveWalletCurrency = walletCurrency || fallbackCurrency;

  const navLinks = [
    { href: "/", label: "Home", icon: Compass },
    { href: "/courses", label: "Catalog", icon: Layers },
    ...(user ? [{ href: "/my-learning", label: "My Learning", icon: BookOpen }] : []),
    ...(isSubscriptionsEnabled ? [{ href: "/subscribe", label: "Subscribe", icon: Zap }] : []),
    ...(user
      ? [
          ...(isBookmarksEnabled ? [{ href: "/bookmarks", label: "Bookmarks", icon: Bookmark }] : []),
          ...(isNotesEnabled ? [{ href: "/notes", label: "Notes", icon: FileText }] : []),
          { href: "/account", label: "Account", icon: User },
        ]
      : []),
    { href: "/faq", label: "Help & FAQ", icon: HelpCircle },
  ];

  return (
    <nav className="sticky top-0 z-40 w-full border-b border-stone-200 dark:border-[#272732] bg-white/90 dark:bg-[#12121a]/90 backdrop-blur-md transition-colors">
      <div className="max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10">
        <div className="flex items-center justify-between h-16 w-full gap-4">
          {/* LEFT / PRIMARY NAVIGATION */}
          <div className="flex items-center gap-6 lg:gap-8 shrink-0">
            <Link
              href="/"
              className="flex items-center group focus:outline-none shrink-0"
            >
              <EdclipseLogo size="sm" showTagline={false} />
            </Link>

            {/* Desktop Navigation Links */}
            <div className="hidden md:flex items-center gap-1 lg:gap-1.5 flex-nowrap">
              {navLinks.map((link) => {
                const Icon = link.icon;
                const isActive =
                  link.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    prefetch={link.href === "/subscribe" && !user ? false : undefined}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                      isActive
                        ? "bg-stone-100 dark:bg-[#181824] text-violet-700 dark:text-violet-400 border border-stone-200 dark:border-[#2d2b42]"
                        : "text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100/70 dark:hover:bg-[#181824]/70"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">{link.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* RIGHT / ACCOUNT & ADMIN */}
          <div className="hidden md:flex items-center gap-2 lg:gap-2.5 ml-auto flex-nowrap shrink-0">
            {user && isPlatformStaffRole(user.role) && (
              <Link
                href="/admin"
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span className="whitespace-nowrap">Admin Panel</span>
              </Link>
            )}

            {/* Ledger 1: Course Access Credit Ledger (Fixed 1-Credit Invariant DEC-002) */}
            {user && !isPlatformStaffRole(user.role) && (
              <div
                className="px-2.5 py-1 rounded-full bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-700/50 text-[11px] font-mono font-bold text-violet-800 dark:text-violet-300 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                title="Course Access Credit Ledger (Fixed 1-Credit Invariant: 1 credit = 1 course unlock)"
              >
                <Layers className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                <span className="whitespace-nowrap">
                  {creditBalance ?? 1} Credit{(creditBalance ?? 1) === 1 ? "" : "s"}
                </span>
              </div>
            )}

            {/* Student Wallet Pill (links directly to /wallet) */}
            {user && isWalletEnabled && (
              <Link
                href="/wallet"
                className="px-2.5 py-1 rounded-full bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                title="Student Wallet Balance"
              >
                <Wallet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="whitespace-nowrap">
                  {formatMoney({
                    amountMinor: walletBalanceMinor ?? 0,
                    currency: effectiveWalletCurrency,
                    showFree: false,
                  })}
                </span>
              </Link>
            )}

            {/* Subscribe CTA or Membership Indicator */}
            {user && !isPlatformStaffRole(user.role) && isSubscriptionsEnabled && (
              hasActiveMembership === false ? (
                <Link
                  href="/subscribe"
                  className="px-2.5 py-1 rounded-full bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 dark:hover:bg-violet-500 text-white text-[11px] font-semibold flex items-center gap-1 shadow-sm shadow-violet-600/20 transition-all cursor-pointer whitespace-nowrap shrink-0"
                  title="Subscribe to unlock courses"
                >
                  <Zap className="w-3 h-3 fill-current text-white shrink-0" />
                  <span className="whitespace-nowrap">Subscribe</span>
                </Link>
              ) : hasActiveMembership === true ? (
                <Link
                  href="/subscribe"
                  className="px-2.5 py-1 rounded-full bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/30 text-[10px] font-mono font-medium text-violet-800 dark:text-violet-300 flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                  title="Active membership period"
                >
                  <Clock className="w-3 h-3 text-violet-600 dark:text-violet-400 shrink-0" />
                  <span className="whitespace-nowrap">Membership • {daysRemaining}d</span>
                </Link>
              ) : null
            )}

            {/* Notification Center */}
            {user && <NotificationCenter />}

            {user ? (
              <>
                <Link
                  href="/account"
                  className="px-2.5 py-1 rounded-full bg-stone-100 dark:bg-zinc-900 hover:bg-stone-200 dark:hover:bg-zinc-800 border border-stone-200 dark:border-zinc-800 text-[11px] font-medium text-stone-700 dark:text-zinc-300 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  title="View account & membership details"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  <span className="whitespace-nowrap truncate max-w-[120px]">{user?.name || (isPlatformStaffRole(user?.role) ? "Admin" : "Student")}</span>
                </Link>

                <button
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-stone-600 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-stone-100 dark:hover:bg-zinc-900 rounded-lg transition-colors border border-transparent hover:border-stone-200 dark:hover:border-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
                  title="Logout from private space"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-nowrap">Logout</span>
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 dark:text-zinc-200 bg-stone-100 hover:bg-stone-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 border border-stone-300/80 dark:border-zinc-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <span>Sign In</span>
              </Link>
            )}
          </div>

          {/* Mobile right items & menu button */}
          <div className="flex md:hidden items-center gap-2">
            {user && (
              <Link
                href="/wallet"
                className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-mono font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 whitespace-nowrap"
              >
                <Wallet className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {formatMoney({
                    amountMinor: walletBalanceMinor ?? 0,
                    currency: effectiveWalletCurrency,
                    showFree: false,
                  })}
                </span>
              </Link>
            )}

            {user && !isPlatformStaffRole(user.role) && hasActiveMembership === false && (
              <Link
                href="/subscribe"
                className="px-2 py-0.5 rounded-full bg-violet-700 dark:bg-violet-600 text-white text-[10px] font-semibold flex items-center gap-1 whitespace-nowrap"
              >
                <Zap className="w-2.5 h-2.5 fill-current" />
                <span>Sub</span>
              </Link>
            )}

            {user && <NotificationCenter />}

            {user && isPlatformStaffRole(user.role) && (
              <Link
                href="/admin"
                className="p-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg"
              >
                <Shield className="w-4 h-4" />
              </Link>
            )}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-900 rounded-lg transition-colors"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu Dropdown */}
      {mobileMenuOpen && (
        <div className="md:hidden border-b border-stone-200 dark:border-[#272732] bg-white dark:bg-[#12121a] px-4 py-3 space-y-2 animate-slide-down">
          {navLinks.map((link) => {
            const Icon = link.icon;
            const isActive =
              link.href === "/"
                ? pathname === "/"
                : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                prefetch={link.href === "/subscribe" && !user ? false : undefined}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium ${
                  isActive
                    ? "bg-stone-100 dark:bg-[#181824] text-violet-700 dark:text-violet-400"
                    : "text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{link.label}</span>
              </Link>
            );
          })}

          {user && isPlatformStaffRole(user.role) && (
            <Link
              href="/admin"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-amber-800 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30"
            >
              <Shield className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Admin Panel</span>
            </Link>
          )}


          {user && !isPlatformStaffRole(user.role) && (
            <div className="pt-2 border-t border-stone-200 dark:border-[#272732] space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-stone-500">Course Credits:</span>
                <span className="px-2 py-0.5 rounded bg-violet-100 dark:bg-violet-950 text-violet-800 dark:text-violet-300 font-bold font-mono">
                  {creditBalance ?? 1} Credit (Fixed Invariant)
                </span>
              </div>
            </div>
          )}

          {user ? (
            <div className="pt-2 border-t border-stone-200 dark:border-zinc-800 flex items-center justify-between">
              <span className="text-xs text-stone-600 dark:text-zinc-400">
                Role: {user?.role || "Student"}
              </span>
              <button
                onClick={handleLogout}
                className="flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 px-2 py-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            </div>
          ) : (
            <div className="pt-2 border-t border-stone-200 dark:border-zinc-800">
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full py-2 px-3 rounded-lg bg-stone-100 dark:bg-zinc-800 text-stone-800 dark:text-zinc-200 text-xs font-semibold text-center block"
              >
                Sign In
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Timed Promotional Popup for eligible students */}
      <PromotionalPopup user={user} />
    </nav>
  );
}
