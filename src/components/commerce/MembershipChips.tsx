"use client";

import React from "react";

export interface MembershipOptionChip {
  tierId: string;
  tierName: string;
  tierSlug: string;
  accessMode?: string;
  relationship: "CURRENT_PLAN" | "DIRECT_INCLUDED" | "ALLOWANCE_ELIGIBLE" | "ALL_ACCESS" | "NOT_INCLUDED" | string;
  allowanceCost?: number;
  isCurrentTier?: boolean;
}

interface MembershipChipsProps {
  membershipOptions?: MembershipOptionChip[];
  isFree?: boolean;
  className?: string;
}

export function MembershipChips({
  membershipOptions,
  isFree = false,
  className = "",
}: MembershipChipsProps) {
  // Non-negotiable requirement: Free courses omit membership chips
  if (isFree || !membershipOptions || membershipOptions.length === 0) {
    return null;
  }

  // Filter to tiers that grant access to this course
  const eligibleTiers = membershipOptions.filter(
    (opt) =>
      opt.relationship === "DIRECT_INCLUDED" ||
      opt.relationship === "ALLOWANCE_ELIGIBLE" ||
      opt.relationship === "ALL_ACCESS"
  );

  if (eligibleTiers.length === 0) {
    return null;
  }

  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      {eligibleTiers.map((tier) => {
        const slug = (tier.tierSlug || tier.tierName || "").toLowerCase();
        let icon = "🟣";
        let tierColorClasses = "bg-purple-950/40 text-purple-300 border-purple-800/40";

        if (
          tier.accessMode === "ALL_PUBLISHED_COURSES_INCLUDED" ||
          tier.relationship === "ALL_ACCESS" ||
          slug.includes("elite") ||
          slug.includes("unlimited")
        ) {
          icon = "👑";
          tierColorClasses = "bg-amber-950/40 text-amber-300 border-amber-800/40";
        } else if (
          tier.accessMode === "UNLIMITED_ALLOWANCE" ||
          slug.includes("plus") ||
          slug.includes("pro")
        ) {
          icon = "💎";
          tierColorClasses = "bg-sky-950/40 text-sky-300 border-sky-800/40";
        }

        let accessText = "Included";
        if (tier.relationship === "ALL_ACCESS") {
          accessText = "All-Access";
        } else if (tier.relationship === "ALLOWANCE_ELIGIBLE") {
          const cost = tier.allowanceCost || 1;
          accessText = `${cost} Credit${cost > 1 ? "s" : ""}`;
        }

        return (
          <span
            key={tier.tierId}
            title={`${tier.tierName}: ${accessText}`}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono border backdrop-blur-xs transition-colors ${tierColorClasses}`}
          >
            <span>{icon}</span>
            <span className="font-semibold">{tier.tierName}:</span>
            <span>{accessText}</span>
          </span>
        );
      })}
    </div>
  );
}
