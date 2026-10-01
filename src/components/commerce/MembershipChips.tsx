"use client";

import React from "react";
import { getTierPresentation } from "@/lib/tier-presentation";

export interface MembershipOptionChip {
  tierId: string;
  tierName: string;
  tierSlug: string;
  icon?: string | null;
  color?: string | null;
  chipClasses?: string | null;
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
        const presentation = getTierPresentation({
          tierName: tier.tierName,
          tierSlug: tier.tierSlug,
          icon: tier.icon,
          color: tier.color,
          chipClasses: tier.chipClasses,
          accessMode: tier.accessMode,
          relationship: tier.relationship,
        });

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
            title={`${presentation.cleanName}: ${accessText}`}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono border backdrop-blur-xs transition-colors ${presentation.chipClasses}`}
          >
            <span>{presentation.icon}</span>
            <span className="font-semibold">{presentation.cleanName}:</span>
            <span>{accessText}</span>
          </span>
        );
      })}
    </div>
  );
}
