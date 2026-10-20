import React, { forwardRef } from "react";
import { Loader2 } from "lucide-react";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "danger"
  | "destructive"
  | "ghost"
  | "outline"
  | "link";

export type ButtonSize = "sm" | "md" | "lg" | "icon" | "icon-sm";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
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
    const baseStyles =
      "inline-flex items-center justify-center font-medium transition-all duration-150 " +
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 " +
      "focus-visible:ring-offset-surface select-none cursor-pointer disabled:active:scale-100 disabled:pointer-events-none " +
      "disabled:bg-surface-subtle disabled:text-content-muted disabled:border-border-base disabled:shadow-none disabled:cursor-not-allowed";

    const sizeStyles: Record<ButtonSize, string> = {
      sm: "h-8 px-3 text-xs gap-1.5 rounded-lg",
      md: "h-10 px-4 text-xs sm:text-sm gap-2 rounded-xl",
      lg: "h-12 px-5 text-sm sm:text-base gap-2.5 rounded-xl",
      icon: "h-10 w-10 p-0 rounded-xl",
      "icon-sm": "h-8 w-8 p-0 rounded-lg",
    };

    const variantStyles: Record<ButtonVariant, string> = {
      primary:
        "bg-brand text-white hover:bg-brand-hover border-t border-white/20 " +
        "shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_2px_4px_rgba(109,40,217,0.22)] active:scale-[0.98]",
      secondary:
        "bg-surface-elevated text-content-primary hover:bg-surface-subtle border border-border-base hover:border-content-muted/40 active:scale-[0.98] shadow-xs",
      danger:
        "bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 border border-rose-500/30 active:scale-[0.98] font-semibold",
      destructive:
        "bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 border border-rose-500/30 active:scale-[0.98] font-semibold",
      ghost:
        "bg-transparent text-content-secondary hover:text-content-primary hover:bg-surface-elevated active:scale-[0.98]",
      outline:
        "bg-transparent text-content-primary border border-border-base hover:border-content-muted/40 hover:bg-surface-elevated active:scale-[0.98]",
      link:
        "bg-transparent text-brand hover:underline p-0 h-auto font-normal active:scale-100 border-none shadow-none",
    };

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || isLoading}
        className={`${baseStyles} ${sizeStyles[size]} ${variantStyles[variant]} ${className}`.trim()}
        {...props}
      >
        {isLoading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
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
