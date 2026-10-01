"use client";

import React from "react";
import { CheckCircle2, Sparkles, Tag } from "lucide-react";
import { formatRegionalPrice } from "@/lib/payments/regional";

export interface PriceBadgeProps {
  priceMinor?: number | null;
  currency?: string;
  formattedPrice?: string;
  originalPriceMinor?: number | null;
  originalFormattedPrice?: string;
  isEnrolled?: boolean;
  isIncludedInMembership?: boolean;
  membershipTierName?: string | null;
  isFree?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
  showIcon?: boolean;
}

export function PriceBadge({
  priceMinor = 0,
  currency = "USD",
  formattedPrice,
  originalPriceMinor,
  originalFormattedPrice,
  isEnrolled = false,
  isIncludedInMembership = false,
  membershipTierName,
  isFree = false,
  size = "sm",
  className = "",
  showIcon = false,
}: PriceBadgeProps) {
  // 1. Enrolled State
  if (isEnrolled) {
    const sizeClasses = {
      sm: "text-[11px] px-2 py-0.5 gap-1",
      md: "text-xs px-2.5 py-1 gap-1.5 font-medium",
      lg: "text-sm px-3.5 py-1.5 gap-2 font-semibold",
    }[size];

    return (
      <span
        className={`inline-flex items-center rounded-full bg-emerald-950/60 text-emerald-300 border border-emerald-600/30 font-medium ${sizeClasses} ${className}`}
      >
        <CheckCircle2 className={size === "lg" ? "w-4 h-4 text-emerald-400" : "w-3 h-3 text-emerald-400"} />
        <span>Enrolled</span>
      </span>
    );
  }

  // 2. Included in Membership State
  if (isIncludedInMembership) {
    const sizeClasses = {
      sm: "text-[11px] px-2 py-0.5 gap-1",
      md: "text-xs px-2.5 py-1 gap-1.5 font-medium",
      lg: "text-sm px-3.5 py-1.5 gap-2 font-semibold",
    }[size];

    return (
      <span
        className={`inline-flex items-center rounded-full bg-violet-950/50 text-violet-300 border border-violet-600/30 ${sizeClasses} ${className}`}
      >
        <Sparkles className={size === "lg" ? "w-4 h-4 text-violet-400" : "w-3 h-3 text-violet-400"} />
        <span>{membershipTierName ? `Included with ${membershipTierName}` : "Included with Membership"}</span>
      </span>
    );
  }

  // 3. Free State
  const numericPrice = typeof priceMinor === "number" ? priceMinor : 0;
  const effectiveFree = isFree || numericPrice <= 0;

  if (effectiveFree) {
    const sizeClasses = {
      sm: "text-[11px] px-2 py-0.5 font-semibold",
      md: "text-xs px-2.5 py-0.5 font-semibold",
      lg: "text-sm px-3 py-1 font-bold",
    }[size];

    return (
      <span
        className={`inline-flex items-center rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 ${sizeClasses} ${className}`}
      >
        Free
      </span>
    );
  }

  // 4. Standard Paid State (Subordinate sizing to not overpower membership chips)
  const displayPrice = formattedPrice || formatRegionalPrice(numericPrice, currency);
  const displayOriginalPrice =
    originalFormattedPrice ||
    (typeof originalPriceMinor === "number" && originalPriceMinor > numericPrice
      ? formatRegionalPrice(originalPriceMinor, currency)
      : null);

  const containerSizes = {
    sm: "text-[11px] px-2 py-0.5 gap-1 font-medium",
    md: "text-xs px-2.5 py-0.5 gap-1.5 font-semibold",
    lg: "text-sm px-3 py-1 gap-2 font-bold",
  }[size];

  return (
    <div
      className={`inline-flex items-center rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300 transition-colors ${containerSizes} ${className}`}
    >
      {showIcon && <Tag className={size === "lg" ? "w-3.5 h-3.5 text-zinc-400" : "w-3 h-3 text-zinc-400"} />}

      {displayOriginalPrice && (
        <span className="text-zinc-500 line-through text-[10px] font-normal mr-0.5">
          {displayOriginalPrice}
        </span>
      )}

      <span className="font-mono tracking-tight text-zinc-200">
        {displayPrice}
      </span>
    </div>
  );
}
