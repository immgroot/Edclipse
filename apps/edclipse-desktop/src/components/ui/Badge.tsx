import React from "react";

export type DesktopBadgeVariant =
  | "brand"
  | "success"
  | "warning"
  | "danger"
  | "error"
  | "info"
  | "neutral"
  | "overlay"
  | "overlay-brand"
  | "starter"
  | "core"
  | "plus"
  | "elite";

export interface BadgeProps {
  children: React.ReactNode;
  variant?: DesktopBadgeVariant;
  size?: "sm" | "md";
  dot?: boolean;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = "neutral",
  size = "sm",
  dot = false,
  className = "",
}) => {
  // 8px radius for compact controls per Sovereign Amethyst specification
  const baseStyles = "inline-flex items-center font-mono font-medium rounded-lg select-none shrink-0";

  const sizeStyles = {
    sm: "px-2 py-0.5 text-[10px] gap-1.5",
    md: "px-2.5 py-1 text-xs gap-2",
  };

  const variantStyles: Record<DesktopBadgeVariant, string> = {
    brand: "bg-brand/15 text-brand dark:text-violet-300 border border-brand/35",
    success: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/35",
    warning: "bg-amber-500/15 text-amber-900 dark:text-amber-200 border border-amber-500/35",
    danger: "bg-rose-500/15 text-rose-800 dark:text-rose-300 border border-rose-500/35",
    error: "bg-rose-500/15 text-rose-800 dark:text-rose-300 border border-rose-500/35",
    info: "bg-sky-500/15 text-sky-800 dark:text-sky-300 border border-sky-500/35",
    neutral: "bg-surface-elevated text-content-primary border border-border-base font-medium",
    overlay: "bg-black/65 text-white border border-white/15 backdrop-blur-xs font-medium shadow-xs",
    "overlay-brand": "bg-black/65 text-violet-300 border border-violet-500/30 backdrop-blur-xs font-medium shadow-xs",
    starter: "bg-surface-elevated text-content-secondary border border-border-base",
    core: "bg-blue-500/15 text-blue-800 dark:text-blue-300 border border-blue-500/30",
    plus: "bg-brand/20 text-brand dark:text-violet-200 border border-brand/40 font-semibold",
    elite: "bg-amber-500/20 text-amber-950 dark:text-amber-200 border border-amber-500/40 font-semibold shadow-xs",
  };

  const dotColors: Record<DesktopBadgeVariant, string> = {
    brand: "bg-brand",
    success: "bg-emerald-500",
    warning: "bg-amber-500",
    danger: "bg-rose-500",
    error: "bg-rose-500",
    info: "bg-sky-500",
    neutral: "bg-content-muted",
    overlay: "bg-white",
    "overlay-brand": "bg-brand",
    starter: "bg-content-muted",
    core: "bg-blue-500",
    plus: "bg-brand",
    elite: "bg-amber-500",
  };

  return (
    <span className={`${baseStyles} ${sizeStyles[size]} ${variantStyles[variant]} ${className}`.trim()}>
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${dotColors[variant]} shrink-0`} aria-hidden="true" />}
      <span>{children}</span>
    </span>
  );
};
