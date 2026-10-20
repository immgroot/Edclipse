import React from "react";

export type DesktopBadgeVariant =
  | "brand"
  | "success"
  | "warning"
  | "danger"
  | "error"
  | "info"
  | "neutral"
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
    brand: "bg-brand/10 text-brand dark:text-violet-300 border border-brand/30",
    success: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30",
    warning: "bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/30",
    danger: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/30",
    error: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/30",
    info: "bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/30",
    neutral: "bg-surface-elevated text-content-secondary border border-border-base font-medium",
    starter: "bg-zinc-500/10 text-zinc-700 dark:text-zinc-300 border border-zinc-500/30",
    core: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/30",
    plus: "bg-brand/15 text-brand dark:text-violet-300 border border-brand/35 font-semibold",
    elite: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/40 font-semibold shadow-xs",
  };

  const dotColors: Record<DesktopBadgeVariant, string> = {
    brand: "bg-brand",
    success: "bg-emerald-500",
    warning: "bg-amber-500",
    danger: "bg-rose-500",
    error: "bg-rose-500",
    info: "bg-sky-500",
    neutral: "bg-content-muted",
    starter: "bg-zinc-500",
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
