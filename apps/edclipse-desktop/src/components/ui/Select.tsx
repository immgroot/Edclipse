import React from "react";
import { ChevronDown } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  helperText?: string;
  options: SelectOption[];
}

export const Select: React.FC<SelectProps> = ({
  label,
  helperText,
  options,
  className = "",
  id,
  ...props
}) => {
  const selectId = id || (label ? label.toLowerCase().replace(/\s+/g, "-") : undefined);

  return (
    <div className="space-y-1.5 w-full">
      {label && (
        <label htmlFor={selectId} className="block text-xs font-semibold text-content-primary">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <select
          id={selectId}
          style={{ colorScheme: "inherit" }}
          className={`w-full appearance-none bg-surface-subtle/60 text-content-primary border border-border-base rounded-xl text-xs py-2 pl-3.5 pr-8 focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer ${className}`}
          {...props}
        >
          {options.map((opt) => (
            <option
              key={opt.value}
              value={opt.value}
              disabled={opt.disabled}
              className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-zinc-100 py-1.5"
            >
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown className="w-3.5 h-3.5 absolute right-3 text-content-muted pointer-events-none" />
      </div>
      {helperText && <p className="text-[11px] text-content-muted">{helperText}</p>}
    </div>
  );
};
