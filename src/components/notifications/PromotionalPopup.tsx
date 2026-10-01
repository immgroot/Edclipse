"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Sparkles, X, ArrowRight, ShieldCheck, Clock } from "lucide-react";
import { SessionUser, isPlatformStaffRole } from "@/lib/types";
import { formatMoney } from "@/lib/payments/regional";

interface PromotionalPopupProps {
  user?: SessionUser | null;
}

export function PromotionalPopup({ user }: PromotionalPopupProps) {
  const [isVisible, setIsVisible] = useState(false);
  const [welcomeOffer, setWelcomeOffer] = useState<any>(null);

  useEffect(() => {
    // Only target active students, ignore platform staff or unauthenticated visitors
    if (!user || isPlatformStaffRole(user.role)) return;

    // Check persistent dismissal in localStorage (suppress popup if dismissed in past 24 hours)
    const dismissedUntil = localStorage.getItem("edclipse_promo_dismissed_until");
    if (dismissedUntil && Number(dismissedUntil) > Date.now()) {
      return;
    }

    // Check if student already has an active subscription
    let timer: NodeJS.Timeout;

    async function checkEligibility() {
      try {
        const meRes = await fetch("/api/auth/me", { cache: "no-store" });
        if (!meRes.ok) return;
        const meData = await meRes.json();
        
        // If user already has an active subscription, do not show Welcome Offer popup
        if (meData.user?.membership?.isActive) return;

        // Fetch active offers
        const offersRes = await fetch("/api/offers", { cache: "no-store" });
        if (!offersRes.ok) return;
        const offersData = await offersRes.json();
        const welcome = (offersData.offers || []).find(
          (o: any) =>
            o.eligibility === "FIRST_SUBSCRIPTION_ONLY" ||
            o.name.toLowerCase().includes("welcome")
        );

        if (welcome) {
          setWelcomeOffer(welcome);
          // Set timed trigger: 7.5 seconds after load
          timer = setTimeout(() => {
            setIsVisible(true);
          }, 7500);
        }
      } catch {
        // ignore
      }
    }

    checkEligibility();

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [user]);

  const handleDismiss = () => {
    setIsVisible(false);
    // Persist dismissal for 24 hours to avoid annoying students on refresh
    const expiry = Date.now() + 24 * 60 * 60 * 1000;
    try {
      localStorage.setItem("edclipse_promo_dismissed_until", expiry.toString());
    } catch {
      // ignore
    }
  };

  if (!isVisible || !welcomeOffer) return null;

  const totalAllowance = welcomeOffer.baseAllowance + (welcomeOffer.bonusAllowance || 0);
  const priceFormatted = formatMoney({
    amountMinor: welcomeOffer.priceMinor ?? 599,
    currency: welcomeOffer.currency || (user as any)?.walletCurrency || "USD",
  });

  return (
    <div className="fixed bottom-6 right-6 z-50 max-w-sm w-full p-4 animate-slide-up">
      <div className="relative overflow-hidden rounded-2xl bg-zinc-950/95 border border-violet-800/40 p-5 shadow-2xl backdrop-blur-xl space-y-4">
        {/* Glow effect */}
        <div className="absolute top-0 right-0 w-32 h-32 bg-violet-600/20 rounded-full blur-2xl pointer-events-none" />

        {/* Close Button */}
        <button
          type="button"
          onClick={handleDismiss}
          className="absolute top-3.5 right-3.5 p-1 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 transition-colors cursor-pointer"
          aria-label="Dismiss promotion"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center text-violet-400">
            <Sparkles className="w-4 h-4 fill-current" />
          </div>
          <div>
            <span className="px-2 py-0.2 rounded-full text-[10px] font-bold uppercase bg-violet-500/20 text-violet-300 border border-violet-500/30">
              Limited Welcome Offer
            </span>
            <h3 className="text-sm font-bold text-zinc-100 mt-0.5">
              Unlock {totalAllowance} Courses for {priceFormatted}
            </h3>
          </div>
        </div>

        {/* Body */}
        <p className="text-xs text-zinc-300 leading-relaxed">
          Upgrade your Free Tier access today! Get {welcomeOffer.durationDays || 45} days of unrestricted learning with {totalAllowance} full course curriculum selections included.
        </p>

        {/* Features snippet */}
        <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-400 font-medium pt-1">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{welcomeOffer.durationDays || 45}-Day Membership</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>{totalAllowance} Full Courses</span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 pt-2 border-t border-zinc-800/80">
          <Link
            href="/subscribe"
            onClick={handleDismiss}
            className="flex-1 py-2 px-3 bg-violet-600 hover:bg-violet-500 active:scale-[0.98] text-white text-xs font-semibold rounded-xl shadow-lg shadow-violet-600/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer text-center"
          >
            <span>Claim for {priceFormatted}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>

          <button
            type="button"
            onClick={handleDismiss}
            className="py-2 px-3 text-xs text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            Maybe Later
          </button>
        </div>
      </div>
    </div>
  );
}
