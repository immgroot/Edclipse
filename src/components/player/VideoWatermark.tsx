"use client";

import React, { useState, useEffect } from "react";

interface VideoWatermarkProps {
  email?: string | null;
  userId?: string | null;
  enabled?: boolean;
}

/**
 * Masks an email for safe watermarking (e.g. "xciel.99@gmail.com" -> "xc***@gmail.com")
 */
function maskEmail(email?: string | null): string {
  if (!email || !email.includes("@")) return "ED-STUDENT";
  const [name, domain] = email.split("@");
  if (name.length <= 2) {
    return `${name}***@${domain}`;
  }
  return `${name.slice(0, 2)}***${name.slice(-1)}@${domain}`;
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
  const shortId = userId ? `ED-${userId.slice(-5).toUpperCase()}` : "ED-LEARNER";

  return (
    <div
      className={`absolute z-30 pointer-events-none select-none transition-all duration-1000 ease-in-out ${POSITIONS[posIndex]}`}
      aria-hidden="true"
    >
      <div className="flex items-center gap-2 px-2.5 py-1 rounded bg-black/20 backdrop-blur-[1px] border border-white/5 text-[11px] font-mono tracking-wider text-white/20">
        <span>{masked}</span>
        <span className="text-white/10">•</span>
        <span>{shortId}</span>
      </div>
    </div>
  );
}
