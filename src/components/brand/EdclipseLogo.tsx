"use client";

import React from "react";

interface EdclipseIconProps {
  size?: number | string;
  className?: string;
  variant?: "dark" | "light" | "accent";
}

/**
 * Clean, minimal vector icon mark for EDCLIPSE:
 * An illuminated celestial eclipse crescent subtly defining a geometric "E"
 * through negative space and clean modern arcs.
 */
export function EdclipseIcon({
  size = 32,
  className = "",
  variant = "accent",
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
        {/* Subtle luminous outer glow */}
        <radialGradient
          id="edclipse-glow"
          cx="50%"
          cy="50%"
          r="50%"
          fx="35%"
          fy="30%"
        >
          <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.4" />
          <stop offset="70%" stopColor="#6366f1" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#4f46e5" stopOpacity="0" />
        </radialGradient>

        {/* Luminous violet-indigo eclipse crescent */}
        <linearGradient
          id="crescent-gradient"
          x1="10%"
          y1="10%"
          x2="90%"
          y2="90%"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#c084fc" />
          <stop offset="45%" stopColor="#8b5cf6" />
          <stop offset="100%" stopColor="#6366f1" />
        </linearGradient>

        {/* Inner eclipse dark body */}
        <linearGradient
          id="core-dark"
          x1="20%"
          y1="20%"
          x2="80%"
          y2="80%"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#1e1b2e" />
          <stop offset="100%" stopColor="#09090b" />
        </linearGradient>

        {/* Light variant gradient */}
        <linearGradient id="light-accent" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#4f46e5" />
        </linearGradient>
      </defs>

      {/* Ambient background glow ring */}
      <circle cx="50" cy="50" r="46" fill="url(#edclipse-glow)" />

      {/* Main outer ring / crescent arc (representing the eclipse illumination) */}
      <circle
        cx="50"
        cy="50"
        r="42"
        stroke={variant === "light" ? "url(#light-accent)" : "url(#crescent-gradient)"}
        strokeWidth="4"
        strokeLinecap="round"
        className="opacity-95"
      />

      {/* Inner celestial dark core */}
      <circle cx="50" cy="50" r="38" fill="url(#core-dark)" />

      {/* Geometric "E" embedded seamlessly within the eclipse aperture */}
      {/* Vertical spine */}
      <rect
        x="34"
        y="28"
        width="6"
        height="44"
        rx="3"
        fill={variant === "light" ? "#4f46e5" : "#e0e7ff"}
      />

      {/* Top horizontal crescent bar */}
      <rect
        x="34"
        y="28"
        width="32"
        height="6"
        rx="3"
        fill={variant === "light" ? "#4f46e5" : "#e0e7ff"}
      />

      {/* Middle horizontal bar (aligned with cosmic horizon) */}
      <rect
        x="34"
        y="47"
        width="22"
        height="6"
        rx="3"
        fill={variant === "light" ? "#6366f1" : "url(#crescent-gradient)"}
      />

      {/* Bottom horizontal crescent bar */}
      <rect
        x="34"
        y="66"
        width="32"
        height="6"
        rx="3"
        fill={variant === "light" ? "#4f46e5" : "#e0e7ff"}
      />

      {/* Luminous corona star point on the upper crescent edge */}
      <circle cx="78" cy="24" r="3.5" fill="#f8fafc" />
      <circle cx="78" cy="24" r="7" fill="#c084fc" opacity="0.4" />
    </svg>
  );
}

interface EdclipseLogoProps {
  size?: "sm" | "md" | "lg" | number;
  showTagline?: boolean;
  taglineText?: string;
  subtitle?: string;
  className?: string;
  iconOnly?: boolean;
}

export function EdclipseLogo({
  size = "md",
  showTagline = false,
  taglineText = "Premium learning. Within reach.",
  subtitle,
  className = "",
  iconOnly = false,
}: EdclipseLogoProps) {
  let iconSize = 32;
  let textClass = "text-base";
  let subClass = "text-[10px]";

  if (size === "sm") {
    iconSize = 24;
    textClass = "text-sm";
    subClass = "text-[9px]";
  } else if (size === "lg") {
    iconSize = 44;
    textClass = "text-xl";
    subClass = "text-xs";
  } else if (typeof size === "number") {
    iconSize = size;
  }

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <div className="relative flex items-center justify-center">
        <EdclipseIcon size={iconSize} />
      </div>

      {!iconOnly && (
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5">
            <span
              className={`font-extrabold tracking-wider text-zinc-100 uppercase ${textClass} font-sans`}
            >
              EDCLIPSE
            </span>
          </div>

          {subtitle ? (
            <span
              className={`font-mono text-violet-400 font-semibold uppercase tracking-widest ${subClass}`}
            >
              {subtitle}
            </span>
          ) : showTagline ? (
            <span className={`text-zinc-400 font-normal leading-tight ${subClass}`}>
              {taglineText}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}
