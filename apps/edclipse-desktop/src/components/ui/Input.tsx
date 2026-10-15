import React from "react";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Input: React.FC<InputProps> = ({
  label,
  helperText,
  error,
  leftIcon,
  rightIcon,
  className = "",
  disabled,
  id,
  ...props
}) => {
  const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, "-") : undefined);

  return (
    <div className="space-y-1.5 w-full">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-semibold text-content-primary">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {leftIcon && (
          <div className="absolute left-3 text-content-muted pointer-events-none shrink-0">
            {leftIcon}
          </div>
        )}
        <input
          id={inputId}
          disabled={disabled}
          style={{ colorScheme: "inherit" }}
          className={`w-full bg-surface-subtle/60 text-content-primary placeholder:text-content-muted border ${
            error ? "border-rose-500 focus:border-rose-500" : "border-border-base focus:border-brand"
          } rounded-xl text-xs py-2 ${leftIcon ? "pl-9" : "pl-3.5"} ${
            rightIcon ? "pr-9" : "pr-3.5"
          } focus:outline-none focus:ring-2 ${
            error ? "focus:ring-rose-500" : "focus:ring-brand"
          } disabled:opacity-50 disabled:cursor-not-allowed transition-all ${className}`}
          {...props}
        />
        {rightIcon && (
          <div className="absolute right-3 text-content-muted pointer-events-none shrink-0">
            {rightIcon}
          </div>
        )}
      </div>
      {error ? (
        <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">{error}</p>
      ) : helperText ? (
        <p className="text-[11px] text-content-muted font-medium">{helperText}</p>
      ) : null}
    </div>
  );
};
