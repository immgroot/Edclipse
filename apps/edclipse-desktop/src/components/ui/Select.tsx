import React, { forwardRef, useId } from "react";
import { ChevronDown } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  helperText?: string;
  error?: string;
  options?: SelectOption[];
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      label,
      helperText,
      error,
      options,
      children,
      className = "",
      id,
      disabled,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const selectId = id || generatedId;
    const helperId = `${selectId}-helper`;
    const errorId = `${selectId}-error`;

    return (
      <div className="space-y-1.5 w-full">
        {label && (
          <label htmlFor={selectId} className="block text-xs font-semibold text-content-primary">
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          <select
            ref={ref}
            id={selectId}
            disabled={disabled}
            aria-invalid={error ? "true" : "false"}
            aria-describedby={error ? errorId : helperText ? helperId : undefined}
            style={{ colorScheme: "inherit" }}
            className={`w-full appearance-none bg-surface-subtle/60 text-content-primary border ${
              error ? "border-rose-500 focus:border-rose-500" : "border-border-base focus:border-brand"
            } rounded-xl text-xs py-2 pl-3.5 pr-8 focus:outline-none focus:ring-2 ${
              error ? "focus:ring-rose-500" : "focus:ring-brand"
            } disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-surface-subtle transition-all cursor-pointer ${className}`}
            {...props}
          >
            {options
              ? options.map((opt) => (
                  <option
                    key={opt.value}
                    value={opt.value}
                    disabled={opt.disabled}
                    className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-zinc-100 py-1.5"
                  >
                    {opt.label}
                  </option>
                ))
              : children}
          </select>
          <ChevronDown className="w-3.5 h-3.5 absolute right-3 text-content-muted pointer-events-none" />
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

Select.displayName = "Select";
