import React, { forwardRef } from "react";
import { Loader2 } from "lucide-react";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "destructive"
  | "danger"
  | "link";

export type ButtonSize = "sm" | "md" | "lg" | "icon" | "icon-sm";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

// Standard focus ring with theme-aware offset and tactile micro-press
const baseStyles =
  "inline-flex items-center justify-center font-medium transition-all duration-150 select-none cursor-pointer " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 " +
  "focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#09090d] " +
  "disabled:active:scale-100 disabled:pointer-events-none " +
  "disabled:bg-stone-200/90 disabled:text-stone-500 disabled:border-stone-300 " +
  "dark:disabled:bg-zinc-800/70 dark:disabled:text-zinc-500 dark:disabled:border-zinc-700/60 " +
  "disabled:shadow-none disabled:cursor-not-allowed";

const sizeStyles: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-lg", // 8px radius for compact controls
  md: "h-10 px-4 text-sm gap-2 rounded-xl",  // 12px radius for standard controls
  lg: "h-12 px-6 text-base gap-2.5 rounded-xl", // 12px radius
  icon: "h-10 w-10 p-0 rounded-xl",
  "icon-sm": "h-8 w-8 p-0 rounded-lg",
};

// Variant mapping: rich, deeper imperial amethyst in light mode, luminous violet in dark mode
const variantStyles: Record<ButtonVariant, string> = {
  primary:
    "bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 dark:hover:bg-violet-500 text-white font-medium " +
    "border-t border-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_2px_5px_rgba(109,40,217,0.22)] " +
    "dark:border-white/25 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_6px_rgba(124,58,237,0.28)] " +
    "active:scale-[0.98]",
  secondary:
    "bg-stone-100 hover:bg-stone-200 text-stone-900 border border-stone-300/90 hover:border-stone-400 " +
    "dark:bg-zinc-800/90 dark:hover:bg-zinc-700/90 dark:text-zinc-100 dark:border-zinc-700/90 " +
    "active:scale-[0.98] shadow-xs",
  outline:
    "bg-transparent hover:bg-stone-100/90 text-stone-900 border border-stone-300 hover:border-stone-400 " +
    "dark:hover:bg-zinc-800/70 dark:text-zinc-100 dark:border-zinc-700 " +
    "active:scale-[0.98]",
  ghost:
    "bg-transparent hover:bg-stone-100 text-stone-800 hover:text-stone-950 " +
    "dark:hover:bg-zinc-800/60 dark:text-zinc-300 dark:hover:text-zinc-100 " +
    "active:scale-[0.98]",
  destructive:
    "bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/30 " +
    "active:scale-[0.98] font-medium",
  danger:
    "bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/30 " +
    "active:scale-[0.98] font-medium",
  link:
    "bg-transparent text-violet-700 hover:text-violet-800 dark:text-violet-400 dark:hover:text-violet-300 " +
    "underline-offset-4 hover:underline p-0 h-auto font-normal active:scale-100 shadow-none border-none",
};

export function getButtonClassName({
  variant = "primary",
  size = "md",
  className = "",
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}): string {
  return `${baseStyles} ${sizeStyles[size]} ${variantStyles[variant]} ${className}`.trim();
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      children,
      variant = "primary",
      size = "md",
      isLoading = false,
      leftIcon,
      rightIcon,
      disabled,
      className = "",
      type = "button",
      ...props
    },
    ref
  ) => {
    const loaderSizes: Record<ButtonSize, string> = {
      sm: "w-3.5 h-3.5",
      md: "w-4 h-4",
      lg: "w-5 h-5",
      icon: "w-4 h-4",
      "icon-sm": "w-3.5 h-3.5",
    };

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || isLoading}
        className={getButtonClassName({ variant, size, className })}
        {...props}
      >
        {isLoading ? (
          <Loader2 className={`${loaderSizes[size]} animate-spin shrink-0`} />
        ) : (
          leftIcon && <span className="shrink-0 inline-flex items-center">{leftIcon}</span>
        )}
        {children && <span>{children}</span>}
        {!isLoading && rightIcon && (
          <span className="shrink-0 inline-flex items-center">{rightIcon}</span>
        )}
      </button>
    );
  }
);

Button.displayName = "Button";
