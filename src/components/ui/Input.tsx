import React, { forwardRef, useId } from "react";

export type InputSize = "md" | "lg";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  success?: boolean;
  inputSize?: InputSize;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      helperText,
      error,
      success,
      inputSize = "md",
      leftIcon,
      rightIcon,
      className = "",
      disabled,
      id,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const inputId = id || generatedId;
    const helperId = `${inputId}-helper`;
    const errorId = `${inputId}-error`;

    const sizeStyles: Record<InputSize, string> = {
      md: `h-10 text-sm ${leftIcon ? "pl-10" : "pl-3.5"} ${rightIcon ? "pr-10" : "pr-3.5"}`,
      lg: `h-12 text-base ${leftIcon ? "pl-11" : "pl-4"} ${rightIcon ? "pr-11" : "pr-4"}`,
    };

    let borderFocusStyles =
      "border-stone-200 dark:border-zinc-800 focus:border-violet-600 focus:ring-2 focus:ring-violet-600/20";
    if (error) {
      borderFocusStyles =
        "border-rose-500 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20";
    } else if (success) {
      borderFocusStyles =
        "border-emerald-500 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20";
    }

    return (
      <div className="space-y-1.5 w-full">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-semibold text-stone-900 dark:text-zinc-100"
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftIcon && (
            <div className="absolute left-3.5 text-stone-400 dark:text-zinc-500 pointer-events-none shrink-0 inline-flex items-center">
              {leftIcon}
            </div>
          )}
          <input
            ref={ref}
            id={inputId}
            disabled={disabled}
            aria-invalid={error ? "true" : "false"}
            aria-describedby={error ? errorId : helperText ? helperId : undefined}
            className={`w-full bg-white dark:bg-zinc-900/90 text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 border rounded-xl font-normal focus:outline-none transition-all duration-150 disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-stone-100 dark:disabled:bg-zinc-900/50 disabled:text-stone-400 dark:disabled:text-zinc-500 disabled:border-stone-200 dark:disabled:border-zinc-800 ${sizeStyles[inputSize]} ${borderFocusStyles} ${className}`.trim()}
            {...props}
          />
          {rightIcon && (
            <div className="absolute right-3.5 text-stone-400 dark:text-zinc-500 shrink-0 inline-flex items-center">
              {rightIcon}
            </div>
          )}
        </div>
        {error ? (
          <p id={errorId} role="alert" className="text-xs text-rose-600 dark:text-rose-400 font-medium">
            {error}
          </p>
        ) : helperText ? (
          <p id={helperId} className="text-xs text-stone-500 dark:text-zinc-400">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = "Input";
