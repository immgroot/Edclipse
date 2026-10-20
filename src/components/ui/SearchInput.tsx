import React, { forwardRef, useId } from "react";
import { Search, X } from "lucide-react";

export interface SearchInputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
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
          <label
            htmlFor={inputId}
            className="block text-xs font-semibold text-stone-900 dark:text-zinc-100"
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center w-full">
          <Search
            className="w-4 h-4 absolute left-3.5 text-stone-400 dark:text-zinc-500 pointer-events-none shrink-0"
            aria-hidden="true"
          />
          <input
            ref={setRefs}
            id={inputId}
            type="search"
            value={value}
            onChange={onChange}
            disabled={disabled}
            placeholder={placeholder}
            aria-label={ariaLabel || label || placeholder}
            className={`w-full bg-white dark:bg-zinc-900/90 text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 border border-stone-200 dark:border-zinc-800 rounded-xl text-sm h-10 pl-10 pr-12 font-normal focus:outline-none focus:border-violet-600 focus:ring-2 focus:ring-violet-600/20 transition-all duration-150 disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-stone-100 dark:disabled:bg-zinc-900/50 disabled:text-stone-400 dark:disabled:text-zinc-500 disabled:border-stone-200 dark:disabled:border-zinc-800 [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none ${className}`.trim()}
            {...props}
          />
          <div className="absolute right-3 flex items-center gap-1.5">
            {hasValue && onClear && !disabled && (
              <button
                type="button"
                onClick={handleClear}
                onKeyDown={handleClearKeyDown}
                aria-label="Clear search"
                className="p-1 rounded-lg text-stone-400 hover:text-stone-700 dark:text-zinc-500 dark:hover:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            {shortcut && !hasValue && (
              <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold text-stone-500 dark:text-zinc-400 bg-stone-100 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 rounded-md shadow-xs select-none pointer-events-none">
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
