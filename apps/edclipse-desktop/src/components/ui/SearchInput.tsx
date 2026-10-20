import React, { forwardRef } from "react";
import { Search, X } from "lucide-react";

export interface SearchInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  onClear?: () => void;
  shortcut?: string;
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(
  (
    {
      value,
      onChange,
      onClear,
      shortcut,
      placeholder = "Search...",
      className = "",
      ...props
    },
    ref
  ) => {
    return (
      <div className={`relative flex items-center w-full ${className}`}>
        <Search className="w-3.5 h-3.5 absolute left-3 text-content-muted pointer-events-none" />
        <input
          ref={ref}
          type="text"
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          style={{ colorScheme: "inherit" }}
          className="w-full bg-surface-subtle/50 text-content-primary placeholder:text-content-muted border border-border-base rounded-xl text-xs py-2 pl-9 pr-14 focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand transition-all"
          {...props}
        />
        <div className="absolute right-2.5 flex items-center gap-1.5">
          {value && onClear && (
            <button
              type="button"
              onClick={onClear}
              className="p-1 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-elevated focus:outline-none focus:ring-2 focus:ring-brand transition-colors"
              title="Clear search"
            >
              <X className="w-3 h-3" />
            </button>
          )}
          {shortcut && !value && (
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[9px] font-mono text-content-secondary font-semibold bg-surface-elevated border border-border-base rounded shadow-xs">
              {shortcut}
            </kbd>
          )}
        </div>
      </div>
    );
  }
);

SearchInput.displayName = "SearchInput";
