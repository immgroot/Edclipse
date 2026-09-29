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
  isFree = false,
  size = "md",
  className = "",
  showIcon = false,
}: PriceBadgeProps) {
  // 1. Enrolled State
  if (isEnrolled) {
    const sizeClasses = {
      sm: "text-xs px-2 py-0.5 gap-1",
      md: "text-xs px-2.5 py-1 gap-1.5 font-medium",
      lg: "text-sm px-3.5 py-1.5 gap-2 font-semibold",
    }[size];

    return (
      <span
        className={`inline-flex items-center rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 shadow-xs dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-600/30 ${sizeClasses} ${className}`}
      >
        <CheckCircle2 className={size === "lg" ? "w-4 h-4 text-emerald-600 dark:text-emerald-400" : "w-3 h-3 text-emerald-600 dark:text-emerald-400"} />
        <span>Enrolled</span>
      </span>
    );
  }

  // 2. Included in Membership State
  if (isIncludedInMembership) {
    const sizeClasses = {
      sm: "text-xs px-2 py-0.5 gap-1",
      md: "text-xs px-2.5 py-1 gap-1.5 font-medium",
      lg: "text-sm px-3.5 py-1.5 gap-2 font-semibold",
    }[size];

    return (
      <span
        className={`inline-flex items-center rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/80 shadow-xs dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-600/30 ${sizeClasses} ${className}`}
      >
        <Sparkles className={size === "lg" ? "w-4 h-4 text-indigo-600 dark:text-indigo-400" : "w-3 h-3 text-indigo-600 dark:text-indigo-400"} />
        <span>Included with Pro</span>
      </span>
    );
  }

  // 3. Free State
  const numericPrice = typeof priceMinor === "number" ? priceMinor : 0;
  const effectiveFree = isFree || numericPrice <= 0;

  if (effectiveFree) {
    const sizeClasses = {
      sm: "text-xs px-2 py-0.5",
      md: "text-xs px-2.5 py-1 font-semibold",
      lg: "text-sm px-3.5 py-1.5 font-bold",
    }[size];

    return (
      <span
        className={`inline-flex items-center rounded-full bg-emerald-500/10 text-emerald-700 border border-emerald-500/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 ${sizeClasses} ${className}`}
      >
        Free
      </span>
    );
  }

  // 4. Standard Paid State with Optional Discount Strikethrough
  const displayPrice = formattedPrice || formatRegionalPrice(numericPrice, currency);
  const displayOriginalPrice =
    originalFormattedPrice ||
    (typeof originalPriceMinor === "number" && originalPriceMinor > numericPrice
      ? formatRegionalPrice(originalPriceMinor, currency)
      : null);

  const containerSizes = {
    sm: "text-xs px-2 py-0.5 gap-1 font-semibold",
    md: "text-sm px-2.5 py-1 gap-1.5 font-bold",
    lg: "text-base px-3.5 py-1.5 gap-2 font-bold",
  }[size];

  return (
    <div
      className={`inline-flex items-center rounded-lg bg-zinc-50 border border-zinc-200 text-zinc-900 shadow-xs transition-colors dark:bg-zinc-900/90 dark:border-zinc-700/80 dark:text-zinc-100 dark:shadow-[0_0_12px_rgba(139,92,246,0.12)] ${containerSizes} ${className}`}
    >
      {showIcon && <Tag className={size === "lg" ? "w-4 h-4 text-violet-600 dark:text-violet-400" : "w-3 h-3 text-violet-600 dark:text-violet-400"} />}

      {displayOriginalPrice && (
        <span className="text-zinc-400 dark:text-zinc-500 line-through text-xs font-normal mr-0.5">
          {displayOriginalPrice}
        </span>
      )}

      <span className="tracking-tight text-zinc-900 dark:text-white">
        {displayPrice}
      </span>
    </div>
  );
}
