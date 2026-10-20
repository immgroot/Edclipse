import { useId } from "react";

export type DesktopLogoLayout = "symbol" | "horizontal" | "stacked";
export type DesktopLogoTheme = "dark" | "light" | "auto";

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

interface DesktopSymbolProps {
  size?: number;
  className?: string;
  theme?: DesktopLogoTheme;
  showBackdrop?: boolean;
}

export function DesktopSymbol({
  size = 32,
  className = "",
  theme = "auto",
  showBackdrop = false,
}: DesktopSymbolProps) {
  const isAuto = theme === "auto";
  const isExplicitDark = theme === "dark";
  const uid = useId().replace(/:/g, "");
  const gradDarkId = `desk-dark-grad-${uid}`;
  const gradLightId = `desk-light-grad-${uid}`;
  const ridgeId = `desk-dark-ridge-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      role="img"
      aria-label="Edclipse Horizon E Symbol"
    >
      <defs>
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
          </>
        )}
        {(isAuto || !isExplicitDark) && (
          <linearGradient id={gradLightId} x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stopColor="#733ffa" />
            <stop offset="35%" stopColor="#6428f5" />
            <stop offset="70%" stopColor="#5518e0" />
            <stop offset="100%" stopColor="#450fc8" />
          </linearGradient>
        )}
      </defs>

      {/* 1. AUTO MODE: Pure CSS theme switching */}
      {isAuto && (
        <>
          {showBackdrop && (
            <>
              <rect
                width="100"
                height="100"
                rx="22"
                fill="#12121a"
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
          <g className="inline dark:hidden">
            <path d={HORIZON_E_PATHS.topArm} fill={`url(#${gradLightId})`} />
            <path d={HORIZON_E_PATHS.horizonArc} fill={`url(#${gradLightId})`} />
            <path d={HORIZON_E_PATHS.bottomArm} fill={`url(#${gradLightId})`} />
          </g>
        </>
      )}

      {/* 2. EXPLICIT DARK MODE */}
      {!isAuto && isExplicitDark && (
        <>
          {showBackdrop && (
            <rect
              width="100"
              height="100"
              rx="22"
              fill="#12121a"
              stroke="#2d2b42"
              strokeWidth="1.5"
            />
          )}
          <g>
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
        </>
      )}

      {/* 3. EXPLICIT LIGHT MODE */}
      {!isAuto && !isExplicitDark && (
        <>
          {showBackdrop && (
            <rect
              width="100"
              height="100"
              rx="22"
              fill="#ffffff"
              stroke="#e7e5e4"
              strokeWidth="1.5"
            />
          )}
          <g>
            <path d={HORIZON_E_PATHS.topArm} fill={`url(#${gradLightId})`} />
            <path d={HORIZON_E_PATHS.horizonArc} fill={`url(#${gradLightId})`} />
            <path d={HORIZON_E_PATHS.bottomArm} fill={`url(#${gradLightId})`} />
          </g>
        </>
      )}
    </svg>
  );
}

interface DesktopLogoProps {
  layout?: DesktopLogoLayout;
  size?: number;
  theme?: DesktopLogoTheme;
  className?: string;
  subtitle?: string;
}

export function DesktopLogo({
  layout = "horizontal",
  size = 32,
  theme = "auto",
  className = "",
  subtitle = "CONTROL CENTER",
}: DesktopLogoProps) {
  const isAuto = theme === "auto";
  const isDark = theme === "dark";

  if (layout === "symbol") {
    return <DesktopSymbol size={size} theme={theme} className={className} />;
  }

  const wordmarkClass = isAuto
    ? "text-stone-900 dark:text-white"
    : isDark
    ? "text-white"
    : "text-stone-900";

  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      <DesktopSymbol size={size} theme={theme} />
      <div className="flex flex-col">
        <span
          className={`font-black font-sans uppercase tracking-[0.24em] leading-none text-xs ${wordmarkClass}`}
        >
          EDCLIPSE
        </span>
        {subtitle && (
          <span className="font-mono text-brand font-bold uppercase tracking-wider text-[9px] mt-0.5">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}
