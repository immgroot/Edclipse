"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Sparkles,
  Zap,
  CheckCircle2,
  ArrowRight,
  Shield,
  Layers,
  Clock,
  BookOpen,
} from "lucide-react";
import { MembershipPromotionConfig } from "@/lib/homepage-builder-types";
import { getTierPresentation } from "@/lib/tier-presentation";
import { PriceBadge } from "@/components/commerce/PriceBadge";

/**
 * 1. Membership Promotion Banner (SectionType: MEMBERSHIP_PROMOTION)
 */
export function MembershipPromotionSection({
  config: propConfig,
  section,
  user,
  isEditor = false,
}: {
  config?: MembershipPromotionConfig;
  section?: any;
  user?: any;
  isEditor?: boolean;
}) {
  const safeConfig: MembershipPromotionConfig = propConfig || section?.membershipPromoConfig || {
    badge: "UNLIMITED ENGINEERING PASS",
    heading: section?.title || "Accelerate Your Engineering Career with All-Access",
    description:
      section?.subtitle ||
      "Get instant access to advanced curriculums, downloadable source repositories, and regular course updates under a single unified subscription.",
    benefits: [
      "Unlimited access to published masterclasses",
      "Interactive exercises and production codebases",
      "Regional pricing in PKR, INR, and USD",
      "Priority community and platform support",
    ],
    primaryCtaText: "Explore Membership Plans",
    primaryCtaLink: "/subscribe",
    secondaryCtaText: "Browse All Courses",
    secondaryCtaLink: "#courses",
  };

  return (
    <div className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-violet-950/60 via-zinc-900/90 to-zinc-950 border border-violet-800/40 p-6 sm:p-10 lg:p-12 shadow-2xl">
      {/* Decorative background glows */}
      <div className="absolute top-0 right-0 -mr-20 -mt-20 w-80 h-80 bg-violet-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-1/3 -mb-20 w-80 h-80 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 max-w-3xl space-y-6">
        {safeConfig.badge && (
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-violet-950/80 border border-violet-800/60 text-violet-300">
            <Sparkles className="w-3.5 h-3.5 text-violet-400" />
            <span>{safeConfig.badge}</span>
          </div>
        )}

        <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-zinc-100 tracking-tight leading-tight">
          {safeConfig.heading}
        </h2>

        {safeConfig.description && (
          <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-2xl">
            {safeConfig.description}
          </p>
        )}

        {/* Benefits list */}
        {safeConfig.benefits && safeConfig.benefits.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {safeConfig.benefits.map((benefit, idx) => (
              <div key={idx} className="flex items-start gap-2.5 text-xs text-zinc-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{benefit}</span>
              </div>
            ))}
          </div>
        )}

        {/* CTA Buttons */}
        <div className="pt-4 flex flex-wrap items-center gap-4">
          {safeConfig.primaryCtaText && (
            <Link
              href={safeConfig.primaryCtaLink || "/subscribe"}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold text-xs shadow-lg shadow-violet-600/25 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <Zap className="w-4 h-4" />
              <span>{safeConfig.primaryCtaText}</span>
              <ArrowRight className="w-4 h-4 ml-1" />
            </Link>
          )}

          {safeConfig.secondaryCtaText && (
            <Link
              href={safeConfig.secondaryCtaLink || "#courses"}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-zinc-900/80 hover:bg-zinc-800 text-zinc-300 hover:text-white font-medium text-xs border border-zinc-700/80 transition-all"
            >
              <span>{safeConfig.secondaryCtaText}</span>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * 2. Membership Comparison Matrix (SectionType: MEMBERSHIP_COMPARISON)
 */
export function MembershipComparisonSection({
  section,
  user,
  tiers: propTiers,
  isEditor = false,
}: {
  section?: any;
  user?: any;
  tiers?: any[];
  isEditor?: boolean;
}) {
  const [fetchedTiers, setFetchedTiers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(!propTiers || propTiers.length === 0);

  useEffect(() => {
    if (propTiers && propTiers.length > 0) return;
    async function loadTiers() {
      try {
        const res = await fetch("/api/membership/tiers", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          setFetchedTiers(data.tiers || []);
        }
      } catch {
        // Fallback
      } finally {
        setIsLoading(false);
      }
    }
    loadTiers();
  }, [propTiers]);

  const tiers = (propTiers && propTiers.length > 0) ? propTiers : fetchedTiers;

  if (tiers.length === 0 && !isLoading) {
    if (!isEditor) return null;
    return (
      <div className="py-8 text-center text-xs text-zinc-500 bg-zinc-950/40 rounded-xl border border-zinc-800">
        No membership tiers found in database.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="text-center max-w-xl mx-auto space-y-2">
        <p className="text-xs font-bold uppercase tracking-wider text-violet-400">
          Flexible Membership Tiers
        </p>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-zinc-100 tracking-tight">
          Choose The Plan That Fits Your Velocity
        </h2>
        <p className="text-xs sm:text-sm text-zinc-400">
          Transparent pricing with regional support. Cancel anytime.
        </p>
      </div>

      {/* Dynamic Adaptive Layout based on Tier Count */}
      <div
        className={
          tiers.length === 1
            ? "max-w-md mx-auto grid grid-cols-1 gap-6 pt-4"
            : tiers.length === 2
            ? "max-w-3xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6 pt-4"
            : tiers.length === 3
            ? "max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-6 pt-4"
            : tiers.length === 4
            ? "max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-4"
            : "flex md:grid md:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 gap-4 overflow-x-auto pb-4 snap-x snap-mandatory pt-4 scrollbar-none"
        }
      >
        {tiers.map((tier) => {
          const presentation = getTierPresentation({
            name: tier.name,
            icon: tier.icon,
            accessMode: tier.accessMode,
          });

          // Parse dynamic benefits if available
          let dynamicBenefits: string[] = [];
          try {
            if (Array.isArray(tier.benefits)) {
              dynamicBenefits = tier.benefits;
            } else if (typeof tier.benefits === "string" && tier.benefits.startsWith("[")) {
              dynamicBenefits = JSON.parse(tier.benefits);
            }
          } catch {
            dynamicBenefits = [];
          }

          if (dynamicBenefits.length === 0) {
            dynamicBenefits = [
              tier.isUnlimited
                ? "Unlimited course unlocks"
                : `${tier.courseAllowance || 3} Course Credits / Period`,
              "High-definition streaming via Bunny CDN",
              "Downloadable source code & notes",
            ];
          }

          return (
            <div
              key={tier.id}
              className={`flex flex-col justify-between p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800/80 hover:border-violet-500/50 shadow-xl transition-all ${
                tiers.length > 4 ? "min-w-[280px] shrink-0 snap-start" : ""
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xl">{presentation.icon}</span>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                    {tier.durationDays || 30} Days
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-bold text-zinc-100">
                    {presentation.cleanName}
                  </h3>
                  {tier.description && (
                    <p className="text-xs text-zinc-400 mt-1 line-clamp-2">
                      {tier.description}
                    </p>
                  )}
                </div>

                <div className="py-2 border-y border-zinc-800/80">
                  <PriceBadge
                    priceMinor={tier.priceMinor}
                    formattedPrice={tier.formattedPrice}
                    currency={tier.currency}
                  />
                </div>

                <div className="space-y-2 text-xs text-zinc-300">
                  {dynamicBenefits.map((benefit, bIdx) => (
                    <div key={bIdx} className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{benefit}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-6 pt-4">
                <Link
                  href="/subscribe"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold text-xs shadow-md transition-colors"
                >
                  <span>Select Plan</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * 3. Current Membership Summary (SectionType: CURRENT_MEMBERSHIP_SUMMARY)
 */
export function CurrentMembershipSummarySection({
  section,
  user,
  isEditor = false,
}: {
  section?: any;
  user?: any;
  isEditor?: boolean;
}) {
  if (!user?.hasActiveMembership && !isEditor) return null;

  const presentation = getTierPresentation({
    name: user?.tierName || "All-Access Membership",
    icon: user?.tierIcon,
  });

  const allowance = user?.allowance?.remaining ?? user?.freeCourseAllowanceRemaining ?? 3;

  return (
    <div className="p-6 rounded-2xl bg-zinc-900/80 border border-violet-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-center gap-4">
        <div className="w-12 h-12 rounded-xl bg-violet-950/80 border border-violet-800/60 flex items-center justify-center text-2xl shrink-0">
          {presentation.icon}
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-violet-400">
              Active Subscription
            </span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          </div>
          <h3 className="text-base font-bold text-zinc-100 mt-0.5">
            {presentation.cleanName}
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            {user.allowance?.isUnlimited
              ? "All courses directly included in your plan"
              : `${allowance} course credit${allowance !== 1 ? "s" : ""} remaining in this billing cycle`}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <Link
          href="/account"
          className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition-colors"
        >
          Manage Membership
        </Link>
        <Link
          href="/courses"
          className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium transition-colors inline-flex items-center gap-1.5"
        >
          <span>Use Credits</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}
