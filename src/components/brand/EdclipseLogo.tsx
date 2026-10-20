"use client";

import React, { useId } from "react";
import { useTheme } from "@/components/theme/ThemeProvider";

export type LogoLayout = "symbol" | "horizontal" | "stacked";
export type LogoTheme = "dark" | "light" | "auto" | "mono-black" | "mono-white";

// Canonical Normalized Vector Paths for Horizon E (viewBox 0 0 100 100)
export const HORIZON_E_PATHS = {
  topArm:
    "M 40.15 23.58 L 80.28 23.58 C 82.78 23.58, 83.53 25.57, 82.53 28.07 L 78.04 34.55 C 76.55 37.04, 73.55 38.53, 69.07 38.53 L 42.9 38.53 L 37.91 48.5 L 29.69 48.5 L 34.67 36.04 L 40.15 23.58 Z",
  horizonArc:
    "M 8 73.93 C 10.49 65.95, 16.23 55.98, 22.96 48.5 C 30.43 40.53, 42.9 41.53, 57.85 45.51 C 71.56 49, 85.27 54.49, 92 58.47 C 83.53 58.97, 72.81 57.48, 62.09 55.98 C 49.13 53.99, 37.91 55.48, 28.69 60.97 C 20.46 65.95, 13.73 72.18, 8 73.93 Z",
  ridge:
    "M 8 73.93 C 10.49 65.95, 16.23 55.98, 22.96 48.5 C 30.43 40.53, 42.9 41.53, 57.85 45.51 C 71.56 49, 85.27 54.49, 92 58.47",
  bottomArm:
    "M 25.45 60.97 L 66.08 62.96 C 69.07 63.46, 70.56 65.95, 69.57 68.94 L 67.07 72.93 C 65.58 75.42, 62.84 76.42, 58.6 76.42 L 19.47 76.42 C 16.72 76.42, 15.73 73.93, 16.72 70.94 L 20.21 60.97 L 25.45 60.97 Z",
};

interface HorizonESymbolProps {
  size?: number | string;
  className?: string;
  theme?: LogoTheme;
  showBackdrop?: boolean;
}

/**
 * Pure SVG Horizon E Standalone Symbol
 * Renders the official founder-approved Concept 2 Horizon E brand mark.
 * Supports pure CSS dark/light adaptation when theme="auto" to guarantee 100% SSR hydration fidelity.
 */
export function HorizonESymbol({
  size = 32,
  className = "",
  theme = "auto",
  showBackdrop = false,
}: HorizonESymbolProps) {
  const uniqueId = useId();
  const themeContext = useTheme();

  const isAuto = theme === "auto";
  const isMono = theme === "mono-black" || theme === "mono-white";
  const monoColor = theme === "mono-black" ? "#000000" : "#ffffff";

  let isExplicitDark = true;
  if (theme === "dark") isExplicitDark = true;
  else if (theme === "light") isExplicitDark = false;
  else if (theme === "mono-white") isExplicitDark = true;
  else if (theme === "mono-black") isExplicitDark = false;
  else {
    isExplicitDark = themeContext.resolvedTheme !== "light";
  }

  const dimension = typeof size === "number" ? `${size}px` : size;
  const gradDarkId = `ed-sym-grad-dark-${uniqueId}`;
  const gradLightId = `ed-sym-grad-light-${uniqueId}`;
  const ridgeId = `ed-sym-ridge-${uniqueId}`;
  const bgDarkId = `ed-sym-bg-dark-${uniqueId}`;

  return (
    <svg
      width={dimension}
      height={dimension}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      role="img"
      aria-label="Edclipse Horizon E brand mark"
    >
      <defs>
        {/* Dark Mode Gradients */}
        {(isAuto || isExplicitDark) && (
          <>
            <linearGradient id={gradDarkId} x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stopColor="#c084fc" />
              <stop offset="35%" stopColor="#a855f7" />
              <stop offset="70%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="#6d28d9" />
            </linearGradient>
            <linearGradient id={ridgeId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
              <stop offset="40%" stopColor="#f3e8ff" stopOpacity="0.95" />
              <stop offset="75%" stopColor="#c084fc" stopOpacity="0.75" />
              <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={bgDarkId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#141424" />
              <stop offset="100%" stopColor="#08080f" />
            </linearGradient>
          </>
        )}

        {/* Light Mode Gradient */}
        {(isAuto || !isExplicitDark) && (
          <linearGradient id={gradLightId} x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stopColor="#733ffa" />
            <stop offset="35%" stopColor="#6428f5" />
            <stop offset="70%" stopColor="#5518e0" />
            <stop offset="100%" stopColor="#450fc8" />
          </linearGradient>
        )}
      </defs>

      {/* 1. AUTO MODE: Pure CSS theme switching (Identical SSR and Client Markup) */}
      {isAuto && (
        <>
          {showBackdrop && (
            <>
              <rect
                width="100"
                height="100"
                rx="22"
                fill={`url(#${bgDarkId})`}
                stroke="#2d2b42"
                strokeWidth="1.5"
                className="hidden dark:inline"
              />
              <rect
                width="100"
                height="100"
                rx="22"
                fill="#ffffff"
                stroke="#e7e5e4"
                strokeWidth="1.5"
                className="inline dark:hidden"
              />
            </>
          )}

          {/* Dark Mode Group */}
          <g className="hidden dark:inline">
            <path d={HORIZON_E_PATHS.topArm} fill={`url(#${gradDarkId})`} />
            <path d={HORIZON_E_PATHS.horizonArc} fill={`url(#${gradDarkId})`} />
            <path
              d={HORIZON_E_PATHS.ridge}
              stroke={`url(#${ridgeId})`}
              strokeWidth="1.4"
              strokeLinecap="round"
            />
            <path d={HORIZON_E_PATHS.bottomArm} fill={`url(#${gradDarkId})`} />
          </g>

          {/* Light Mode Group */}
          <g className="inline dark:hidden">
            <path d={HORIZON_E_PATHS.topArm} fill={`url(#${gradLightId})`} />
            <path d={HORIZON_E_PATHS.horizonArc} fill={`url(#${gradLightId})`} />
            <path d={HORIZON_E_PATHS.bottomArm} fill={`url(#${gradLightId})`} />
          </g>
        </>
      )}

      {/* 2. EXPLICIT THEME MODE */}
      {!isAuto && (
        <>
          {showBackdrop && (
            <rect
              width="100"
              height="100"
              rx="22"
              fill={isExplicitDark ? `url(#${bgDarkId})` : "#ffffff"}
              stroke={isExplicitDark ? "#2d2b42" : "#e7e5e4"}
              strokeWidth="1.5"
            />
          )}

          <g>
            <path
              d={HORIZON_E_PATHS.topArm}
              fill={isMono ? monoColor : isExplicitDark ? `url(#${gradDarkId})` : `url(#${gradLightId})`}
            />
            <path
              d={HORIZON_E_PATHS.horizonArc}
              fill={isMono ? monoColor : isExplicitDark ? `url(#${gradDarkId})` : `url(#${gradLightId})`}
            />
            {isExplicitDark && !isMono && (
              <path
                d={HORIZON_E_PATHS.ridge}
                stroke={`url(#${ridgeId})`}
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            )}
            <path
              d={HORIZON_E_PATHS.bottomArm}
              fill={isMono ? monoColor : isExplicitDark ? `url(#${gradDarkId})` : `url(#${gradLightId})`}
            />
          </g>
        </>
      )}
    </svg>
  );
}

// Backward-compatible alias for existing imports
export const EdclipseIcon = HorizonESymbol;

export interface EdclipseLogoProps {
  layout?: LogoLayout;
  size?: "xs" | "sm" | "md" | "lg" | "xl" | number;
  theme?: LogoTheme;
  variant?: "dark" | "light" | "auto"; // Backward compatibility alias for theme
  showTagline?: boolean;
  taglineText?: string;
  subtitle?: string;
  className?: string;
  iconOnly?: boolean;
  priority?: boolean;
}

/**
 * Universal Master EDCLIPSE Brand Component
 * Automatically switches between Dark Mode, Light Mode, and System appearance.
 * Supports: symbol, horizontal, and stacked layouts.
 * Uses pure CSS classes for auto theme modes to ensure 100% SSR hydration fidelity.
 */
export function EdclipseLogo({
  layout = "horizontal",
  size = "md",
  theme,
  variant,
  showTagline = false,
  taglineText = "LEARN · CREATE · EVOLVE",
  subtitle,
  className = "",
  iconOnly = false,
}: EdclipseLogoProps) {
  // Resolve active theme: explicit prop takes precedence, then variant, then auto
  const resolvedThemeSetting: LogoTheme = theme || variant || "auto";

  // Size specifications
  let symbolDimension = 32;
  let wordmarkClass = "text-lg";
  let taglineClass = "text-[9px]";

  if (size === "xs") {
    symbolDimension = 20;
    wordmarkClass = "text-xs tracking-wider";
    taglineClass = "text-[7.5px]";
  } else if (size === "sm") {
    symbolDimension = 26;
    wordmarkClass = "text-base";
    taglineClass = "text-[8.5px]";
  } else if (size === "md") {
    symbolDimension = 34;
    wordmarkClass = "text-xl";
    taglineClass = "text-[10px]";
  } else if (size === "lg") {
    symbolDimension = 44;
    wordmarkClass = "text-2xl";
    taglineClass = "text-xs";
  } else if (size === "xl") {
    symbolDimension = 58;
    wordmarkClass = "text-3xl";
    taglineClass = "text-sm";
  } else if (typeof size === "number") {
    symbolDimension = size;
  }

  // If iconOnly is specified, force symbol layout
  const activeLayout = iconOnly ? "symbol" : layout;

  // Pure CSS-driven color mappings: auto mode uses Tailwind dark: variant to guarantee SSR hydration parity
  let wordmarkTextColor = "text-stone-900 dark:text-white";
  let taglineColor = "text-purple-700 dark:text-violet-400";
  let subtitleColor = "text-violet-700 font-bold dark:text-violet-400";

  if (resolvedThemeSetting === "dark") {
    wordmarkTextColor = "text-white";
    taglineColor = "text-violet-400";
    subtitleColor = "text-violet-400";
  } else if (resolvedThemeSetting === "light") {
    wordmarkTextColor = "text-stone-900";
    taglineColor = "text-purple-700";
    subtitleColor = "text-violet-700 font-bold";
  } else if (resolvedThemeSetting === "mono-white") {
    wordmarkTextColor = "text-white";
    taglineColor = "text-white";
    subtitleColor = "text-white";
  } else if (resolvedThemeSetting === "mono-black") {
    wordmarkTextColor = "text-black";
    taglineColor = "text-black";
    subtitleColor = "text-black";
  }

  // 1. SYMBOL ONLY LAYOUT
  if (activeLayout === "symbol") {
    return (
      <div className={`inline-flex items-center justify-center shrink-0 ${className}`}>
        <HorizonESymbol size={symbolDimension} theme={resolvedThemeSetting} />
      </div>
    );
  }

  // 2. STACKED LAYOUT (Centered symbol on top, wordmark below)
  if (activeLayout === "stacked") {
    return (
      <div className={`flex flex-col items-center text-center select-none ${className}`}>
        <HorizonESymbol size={symbolDimension * 1.5} theme={resolvedThemeSetting} />
        <div className="mt-3 flex flex-col items-center">
          <span
            className={`font-black font-sans uppercase tracking-[0.28em] leading-none ${wordmarkClass} ${wordmarkTextColor}`}
          >
            EDCLIPSE
          </span>
          {subtitle ? (
            <span className={`font-mono font-bold uppercase tracking-widest mt-1 text-[10px] ${subtitleColor}`}>
              {subtitle}
            </span>
          ) : showTagline ? (
            <span
              className={`font-semibold tracking-[0.30em] uppercase mt-1.5 ${taglineClass} ${taglineColor}`}
            >
              {taglineText}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  // 3. HORIZONTAL LAYOUT (Standard Navbar / Header lockup)
  return (
    <div className={`flex items-center gap-3 select-none ${className}`}>
      <div className="relative flex items-center justify-center shrink-0">
        <HorizonESymbol size={symbolDimension} theme={resolvedThemeSetting} />
      </div>

      <div className="flex flex-col justify-center">
        <div className="flex items-center gap-2">
          <span
            className={`font-black font-sans uppercase tracking-[0.25em] leading-none ${wordmarkClass} ${wordmarkTextColor}`}
          >
            EDCLIPSE
          </span>
        </div>

        {subtitle ? (
          <span className={`font-mono font-bold uppercase tracking-widest mt-1 text-[9px] ${subtitleColor}`}>
            {subtitle}
          </span>
        ) : showTagline ? (
          <span
            className={`font-semibold tracking-[0.28em] uppercase mt-1 ${taglineClass} ${taglineColor}`}
          >
            {taglineText}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export default EdclipseLogo;
