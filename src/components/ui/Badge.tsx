import React from "react";

export type BadgeVariant =
  | "brand"
  | "success"
  | "warning"
  | "error"
  | "danger"
  | "info"
  | "neutral"
  | "overlay"
  | "overlay-brand"
  | "starter"
  | "core"
  | "plus"
  | "elite";

export type BadgeSize = "sm" | "md";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
  dot?: boolean;
  icon?: React.ReactNode;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = "neutral",
  size = "sm",
  dot = false,
  icon,
  className = "",
  ...props
}) => {
  // Compact 8px radius per founder specification
  const baseStyles =
    "inline-flex items-center font-medium rounded-lg select-none shrink-0 transition-colors";

  const sizeStyles: Record<BadgeSize, string> = {
    sm: "px-2 py-0.5 text-[11px] gap-1.5 leading-tight",
    md: "px-2.5 py-1 text-xs gap-1.5 leading-normal",
  };

  const variantStyles: Record<BadgeVariant, string> = {
    brand:
      "bg-violet-500/15 text-violet-800 dark:text-violet-300 border border-violet-500/30",
    success:
      "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30",
    warning:
      "bg-amber-500/15 text-amber-900 dark:text-amber-200 border border-amber-500/35",
    error:
      "bg-rose-500/15 text-rose-800 dark:text-rose-300 border border-rose-500/30",
    danger:
      "bg-rose-500/15 text-rose-800 dark:text-rose-300 border border-rose-500/30",
    info:
      "bg-sky-500/15 text-sky-800 dark:text-sky-300 border border-sky-500/30",
    neutral:
      "bg-stone-100 text-stone-800 border border-stone-300/80 dark:bg-zinc-800/80 dark:text-zinc-200 dark:border-zinc-700/80",
    overlay:
      "bg-black/65 text-white border border-white/15 backdrop-blur-xs font-medium shadow-xs",
    "overlay-brand":
      "bg-black/65 text-violet-300 border border-violet-500/30 backdrop-blur-xs font-medium shadow-xs",
    // Membership Tiers
    starter:
      "bg-zinc-500/15 text-zinc-800 dark:text-zinc-200 border border-zinc-500/30",
    core:
      "bg-blue-500/15 text-blue-800 dark:text-blue-300 border border-blue-500/30",
    plus:
      "bg-violet-500/20 text-violet-900 dark:text-violet-200 border border-violet-500/35 font-semibold",
    elite:
      "bg-amber-500/20 text-amber-950 dark:text-amber-200 border border-amber-500/40 font-semibold shadow-xs",
  };

  const dotColors: Record<BadgeVariant, string> = {
    brand: "bg-violet-600 dark:bg-violet-400",
    success: "bg-emerald-600 dark:bg-emerald-400",
    warning: "bg-amber-600 dark:bg-amber-400",
    error: "bg-rose-600 dark:bg-rose-400",
    danger: "bg-rose-600 dark:bg-rose-400",
    info: "bg-sky-600 dark:bg-sky-400",
    neutral: "bg-stone-600 dark:bg-zinc-400",
    overlay: "bg-white",
    "overlay-brand": "bg-violet-400",
    starter: "bg-zinc-600 dark:bg-zinc-400",
    core: "bg-blue-600 dark:bg-blue-400",
    plus: "bg-violet-600 dark:bg-violet-400",
    elite: "bg-amber-600 dark:bg-amber-400",
  };

  return (
    <span
      className={`${baseStyles} ${sizeStyles[size]} ${variantStyles[variant]} ${className}`.trim()}
      {...props}
    >
      {dot && (
        <span
          className={`w-1.5 h-1.5 rounded-full ${dotColors[variant]} shrink-0`}
          aria-hidden="true"
        />
      )}
      {icon && <span className="shrink-0 inline-flex items-center" aria-hidden="true">{icon}</span>}
      <span>{children}</span>
    </span>
  );
};
