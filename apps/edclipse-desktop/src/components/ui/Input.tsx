import React, { forwardRef, useId } from "react";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  success?: boolean;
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

    let borderStyles = "border-border-base focus:border-brand focus:ring-brand";
    if (error) {
      borderStyles = "border-rose-500 focus:border-rose-500 focus:ring-rose-500";
    } else if (success) {
      borderStyles = "border-emerald-500 focus:border-emerald-500 focus:ring-emerald-500";
    }

    return (
      <div className="space-y-1.5 w-full">
        {label && (
          <label htmlFor={inputId} className="block text-xs font-semibold text-content-primary">
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftIcon && (
            <div className="absolute left-3.5 text-content-muted pointer-events-none shrink-0 inline-flex items-center">
              {leftIcon}
            </div>
          )}
          <input
            ref={ref}
            id={inputId}
            disabled={disabled}
            aria-invalid={error ? "true" : "false"}
            aria-describedby={error ? errorId : helperText ? helperId : undefined}
            style={{ colorScheme: "inherit" }}
            className={`w-full bg-surface-subtle/60 text-content-primary placeholder:text-content-muted border rounded-xl text-xs py-2 h-10 ${
              leftIcon ? "pl-9" : "pl-3.5"
            } ${rightIcon ? "pr-9" : "pr-3.5"} focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-content-muted transition-all duration-150 ${borderStyles} ${className}`.trim()}
            {...props}
          />
          {rightIcon && (
            <div className="absolute right-3.5 text-content-muted shrink-0 inline-flex items-center">
              {rightIcon}
            </div>
          )}
        </div>
        {error ? (
          <p id={errorId} role="alert" className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">{error}</p>
        ) : helperText ? (
          <p id={helperId} className="text-[11px] text-content-muted font-medium">{helperText}</p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = "Input";
