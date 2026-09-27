"use client";

import React from "react";

interface VideoWatermarkProps {
  userName?: string | null;
  enabled?: boolean;
}

/**
 * Derives a clean student username for the watermark.
 * Rules:
 * - Uses ONLY the authenticated user's safe display name / username.
 * - Strips whitespace and non-alphanumeric/safe characters.
 * - Safe generic fallback: "student" -> EDCLIPSE@student.
 * - NEVER falls back to email, email prefix, database ID, UUID, internal identifiers, or untrusted query params.
 */
function getWatermarkUsername(userName?: string | null): string {
  if (userName && typeof userName === "string") {
    const cleaned = userName.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "");
    if (cleaned.length > 0) {
      return cleaned;
    }
  }
  return "student";
}

export function VideoWatermark({
  userName,
  enabled = true,
}: VideoWatermarkProps) {
  if (!enabled) return null;

  const displayUser = getWatermarkUsername(userName);
  const watermarkText = `EDCLIPSE@${displayUser}`;

  return (
    <div
      className="absolute top-2.5 left-3 z-40 pointer-events-none select-none transition-opacity duration-300"
      aria-hidden="true"
    >
      <span className="text-[11px] sm:text-xs font-mono font-medium tracking-wider text-white/40 select-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
        {watermarkText}
      </span>
    </div>
  );
}
