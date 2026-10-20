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
      disabled,
      id,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const selectId = id || generatedId;
    const helperId = `${selectId}-helper`;
    const errorId = `${selectId}-error`;

    const borderFocusStyles = error
      ? "border-rose-500 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20"
      : "border-stone-200 dark:border-zinc-800 focus:border-violet-600 focus:ring-2 focus:ring-violet-600/20";

    return (
      <div className="space-y-1.5 w-full">
        {label && (
          <label
            htmlFor={selectId}
            className="block text-xs font-semibold text-stone-900 dark:text-zinc-100"
          >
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
            className={`w-full appearance-none bg-white dark:bg-zinc-900/90 text-stone-900 dark:text-zinc-100 border rounded-xl text-sm h-10 pl-3.5 pr-9 font-normal focus:outline-none transition-all duration-150 disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-stone-100 dark:disabled:bg-zinc-900/50 disabled:text-stone-400 dark:disabled:text-zinc-500 disabled:border-stone-200 dark:disabled:border-zinc-800 cursor-pointer ${borderFocusStyles} ${className}`.trim()}
            {...props}
          >
            {options
              ? options.map((opt) => (
                  <option
                    key={opt.value}
                    value={opt.value}
                    disabled={opt.disabled}
                    className="bg-white text-stone-900 dark:bg-zinc-900 dark:text-zinc-100 py-1.5"
                  >
                    {opt.label}
                  </option>
                ))
              : children}
          </select>
          <ChevronDown
            className="w-4 h-4 absolute right-3 text-stone-400 dark:text-zinc-500 pointer-events-none shrink-0"
            aria-hidden="true"
          />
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

Select.displayName = "Select";
