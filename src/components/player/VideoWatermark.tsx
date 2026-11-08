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
export function getWatermarkUsername(userName?: string | null): string {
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
      className="watermark-drift absolute pointer-events-none select-none z-40 transition-opacity duration-300"
      aria-hidden="true"
      data-testid="video-watermark"
    >
      <span className="text-[10px] sm:text-xs font-mono font-medium tracking-wider text-white/40 bg-black/35 backdrop-blur-xs px-2.5 py-0.5 rounded-md border border-white/10 select-none drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
        {watermarkText}
      </span>
    </div>
  );
}
