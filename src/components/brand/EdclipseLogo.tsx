"use client";

import React from "react";

interface EdclipseIconProps {
  size?: number | string;
  className?: string;
  variant?: "dark" | "light" | "appIcon";
}

/**
 * Approved EDCLIPSE Logo Mark:
 * An eclipsed celestial disk with a luminous crescent corona on the upper-left,
 * embedding three horizontal capsule bars inside that form the iconic geometric "E".
 * Based directly on approved reference media_1790356024099.jpg.
 */
export function EdclipseIcon({
  size = 32,
  className = "",
  variant = "dark",
}: EdclipseIconProps) {
  const dimension = typeof size === "number" ? `${size}px` : size;

  return (
    <svg
      width={dimension}
      height={dimension}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-label="Edclipse logo mark"
    >
      <defs>
        {/* Soft atmospheric cosmic glow */}
        <radialGradient
          id="edclipse-outer-glow"
          cx="40%"
          cy="35%"
          r="60%"
          fx="35%"
          fy="30%"
        >
          <stop offset="0%" stopColor="#c084fc" stopOpacity="0.45" />
          <stop offset="40%" stopColor="#8b5cf6" stopOpacity="0.25" />
          <stop offset="80%" stopColor="#6366f1" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#4f46e5" stopOpacity="0" />
        </radialGradient>

        {/* Luminous corona crescent gradient */}
        <linearGradient
          id="edclipse-crescent-rim"
          x1="15%"
          y1="80%"
          x2="85%"
          y2="15%"
        >
          <stop offset="0%" stopColor="#6366f1" stopOpacity="0.2" />
          <stop offset="35%" stopColor="#8b5cf6" />
          <stop offset="70%" stopColor="#c084fc" />
          <stop offset="95%" stopColor="#ffffff" />
        </linearGradient>

        {/* Deep celestial body gradient */}
        <linearGradient
          id="edclipse-disk-body"
          x1="20%"
          y1="20%"
          x2="85%"
          y2="85%"
        >
          <stop offset="0%" stopColor="#141522" />
          <stop offset="100%" stopColor="#08090f" />
        </linearGradient>
      </defs>

      {/* App-icon rounded rectangle backdrop if appIcon variant */}
      {variant === "appIcon" && (
        <rect width="100" height="100" rx="22" fill="#0b0c14" />
      )}

      {/* Outer ambient glow halo */}
      <circle cx="50" cy="50" r="46" fill="url(#edclipse-outer-glow)" />

      {/* Subtle outer orbit ring */}
      <circle
        cx="50"
        cy="50"
        r="42.5"
        stroke="#8b5cf6"
        strokeWidth="1"
        strokeOpacity="0.3"
      />

      {/* Brilliant crescent corona on upper-left edge */}
      <path
        d="M 12 60 A 42.5 42.5 0 0 1 84 22"
        stroke="url(#edclipse-crescent-rim)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />

      {/* Primary celestial eclipse dark disk */}
      <circle
        cx="50"
        cy="50"
        r="40"
        fill={variant === "light" ? "#12131c" : "url(#edclipse-disk-body)"}
      />

      {/* The 3 iconic horizontal bars forming the geometric 'E' rays */}
      {/* Top horizontal capsule bar */}
      <rect
        x="36"
        y="33.5"
        width="38"
        height="7.5"
        rx="3.75"
        fill="#ffffff"
      />

      {/* Middle horizontal capsule bar (indented on left) */}
      <rect
        x="47.5"
        y="46.25"
        width="26.5"
        height="7.5"
        rx="3.75"
        fill="#ffffff"
      />

      {/* Bottom horizontal capsule bar */}
      <rect
        x="36"
        y="59"
        width="38"
        height="7.5"
        rx="3.75"
        fill="#ffffff"
      />

      {/* Atmospheric eclipse sparkle on crescent rim */}
      <circle cx="28" cy="23" r="2" fill="#ffffff" />
      <circle cx="28" cy="23" r="4.5" fill="#c084fc" opacity="0.5" />
    </svg>
  );
}

interface EdclipseLogoProps {
  size?: "sm" | "md" | "lg" | "xl" | number;
  showTagline?: boolean;
  taglineText?: string;
  subtitle?: string;
  className?: string;
  iconOnly?: boolean;
  variant?: "dark" | "light";
}

export function EdclipseLogo({
  size = "md",
  showTagline = false,
  taglineText = "Premium learning. Within reach.",
  subtitle,
  className = "",
  iconOnly = false,
  variant = "dark",
}: EdclipseLogoProps) {
  let iconSize = 34;
  let textClass = "text-lg";
  let subClass = "text-[11px]";

  if (size === "sm") {
    iconSize = 26;
    textClass = "text-base";
    subClass = "text-[10px]";
  } else if (size === "lg") {
    iconSize = 44;
    textClass = "text-2xl";
    subClass = "text-xs";
  } else if (size === "xl") {
    iconSize = 56;
    textClass = "text-3xl";
    subClass = "text-sm";
  } else if (typeof size === "number") {
    iconSize = size;
  }

  const textColor = variant === "light" ? "text-zinc-900" : "text-white";
  const taglineColor = variant === "light" ? "text-zinc-500" : "text-zinc-400";

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <div className="relative flex items-center justify-center shrink-0">
        <EdclipseIcon size={iconSize} variant={variant} />
      </div>

      {!iconOnly && (
        <div className="flex flex-col select-none">
          <div className="flex items-center gap-2">
            <span
              className={`font-bold tracking-tight ${textColor} ${textClass} font-sans leading-none`}
            >
              Edclipse
            </span>
          </div>

          {subtitle ? (
            <span
              className={`font-mono text-violet-400 font-semibold uppercase tracking-widest mt-1 ${subClass}`}
            >
              {subtitle}
            </span>
          ) : showTagline ? (
            <span className={`${taglineColor} font-normal leading-tight mt-1 ${subClass}`}>
              {taglineText}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}
