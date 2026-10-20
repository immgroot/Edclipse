import React, { forwardRef, useId } from "react";
import { Search, X } from "lucide-react";

export interface SearchInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  onClear?: () => void;
  shortcut?: string;
  label?: string;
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
      disabled = false,
      label,
      id,
      "aria-label": ariaLabel,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const inputId = id || generatedId;
    const hasValue = Boolean(value && String(value).length > 0);
    const innerRef = React.useRef<HTMLInputElement | null>(null);

    const setRefs = (el: HTMLInputElement | null) => {
      innerRef.current = el;
      if (typeof ref === "function") {
        ref(el);
      } else if (ref) {
        ref.current = el;
      }
    };

    const handleClear = () => {
      if (disabled || !onClear) return;
      onClear();
      innerRef.current?.focus();
    };

    const handleClearKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if ((e.key === "Enter" || e.key === " ") && onClear && !disabled) {
        e.preventDefault();
        handleClear();
      }
    };

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label htmlFor={inputId} className="block text-xs font-semibold text-content-primary">
            {label}
          </label>
        )}
        <div className={`relative flex items-center w-full ${className}`}>
          <Search className="w-3.5 h-3.5 absolute left-3 text-content-muted pointer-events-none" />
          <input
            ref={setRefs}
            id={inputId}
            type="search"
            value={value}
            onChange={onChange}
            disabled={disabled}
            placeholder={placeholder}
            aria-label={ariaLabel || label || placeholder}
            style={{ colorScheme: "inherit" }}
            className="w-full bg-surface-subtle/50 text-content-primary placeholder:text-content-muted border border-border-base rounded-xl text-xs py-2 pl-9 pr-14 focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand transition-all disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-surface-subtle [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
            {...props}
          />
          <div className="absolute right-2.5 flex items-center gap-1.5">
            {hasValue && onClear && !disabled && (
              <button
                type="button"
                onClick={handleClear}
                onKeyDown={handleClearKeyDown}
                className="p-1 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-elevated focus:outline-none focus:ring-2 focus:ring-brand transition-colors cursor-pointer"
                title="Clear search"
                aria-label="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
            {shortcut && !hasValue && (
              <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[9px] font-mono text-content-secondary font-semibold bg-surface-elevated border border-border-base rounded shadow-xs select-none pointer-events-none">
                {shortcut}
              </kbd>
            )}
          </div>
        </div>
      </div>
    );
  }
);

SearchInput.displayName = "SearchInput";
