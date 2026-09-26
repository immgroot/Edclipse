"use client";

import React, { useState, useEffect } from "react";

interface VideoWatermarkProps {
  email?: string | null;
  userId?: string | null;
  enabled?: boolean;
}

/**
 * Masks an email for safe watermarking (e.g. "paul.smith@gmail.com" -> "pa***@gmail.com")
 */
function maskEmail(email?: string | null): string {
  if (!email || !email.includes("@")) return "student@edclipse.com";
  const [name, domain] = email.split("@");
  if (name.length <= 2) {
    return `${name}***@${domain}`;
  }
  return `${name.slice(0, 2)}***@${domain}`;
}

const POSITIONS = [
  "top-6 left-8",
  "top-6 right-8",
  "bottom-20 left-8",
  "bottom-20 right-8",
  "top-1/3 left-12",
  "top-2/3 right-12",
  "top-1/2 left-1/4",
];

export function VideoWatermark({
  email,
  userId,
  enabled = true,
}: VideoWatermarkProps) {
  const [posIndex, setPosIndex] = useState(0);

  useEffect(() => {
    if (!enabled) return;

    // Reposition watermark every 25 seconds across safe coordinates
    const interval = setInterval(() => {
      setPosIndex((prev) => (prev + 1) % POSITIONS.length);
    }, 25000);

    return () => clearInterval(interval);
  }, [enabled]);

  if (!enabled) return null;

  const masked = maskEmail(email);
  // Short ID format: USR-8F21
  const shortId = userId
    ? `USR-${userId.replace(/[^a-zA-Z0-9]/g, "").slice(-4).toUpperCase()}`
    : "USR-STUDENT";

  return (
    <div
      className={`absolute z-40 pointer-events-none select-none transition-all duration-1000 ease-in-out ${POSITIONS[posIndex]}`}
      aria-hidden="true"
    >
      <div className="flex items-center gap-2 px-3 py-1 rounded bg-black/40 backdrop-blur-[2px] border border-white/10 text-[11px] font-mono tracking-wider text-white/35 shadow-sm">
        <span className="font-semibold text-white/45">Edclipse</span>
        <span className="text-white/20">•</span>
        <span>{masked}</span>
        <span className="text-white/20">•</span>
        <span className="font-semibold">{shortId}</span>
      </div>
    </div>
  );
}
