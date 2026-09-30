"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, ShieldAlert, ArrowLeft } from "lucide-react";

interface FeatureUnavailableProps {
  title?: string;
  featureName?: string;
  description?: string;
  isCircuitTripped?: boolean;
  backHref?: string;
  backLabel?: string;
}

export function FeatureUnavailable({
  title,
  featureName,
  description = "This feature is currently disabled or temporarily paused by system administrators. Existing records remain safely preserved.",
  isCircuitTripped = false,
  backHref = "/",
  backLabel = "Return Home",
}: FeatureUnavailableProps) {
  const displayTitle = title || (featureName ? `${featureName} Unavailable` : "Feature Unavailable");
  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center p-6 text-center">
      <div className="w-14 h-14 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-4 shadow-md">
        {isCircuitTripped ? (
          <ShieldAlert className="w-7 h-7 text-rose-400" />
        ) : (
          <AlertTriangle className="w-7 h-7 text-amber-400" />
        )}
      </div>

      <h2 className="text-lg font-bold text-zinc-100 mb-2">{displayTitle}</h2>
      <p className="text-xs text-zinc-400 max-w-md mb-6 leading-relaxed">
        {description}
      </p>

      <Link
        href={backHref}
        className="inline-flex items-center gap-2 px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>{backLabel}</span>
      </Link>
    </div>
  );
}
