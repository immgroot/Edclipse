import React, { forwardRef, useId } from "react";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  helperText?: string;
  error?: string;
  success?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      label,
      helperText,
      error,
      success,
      className = "",
      disabled,
      id,
      rows = 4,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const textareaId = id || generatedId;
    const helperId = `${textareaId}-helper`;
    const errorId = `${textareaId}-error`;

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
            htmlFor={textareaId}
            className="block text-xs font-semibold text-stone-900 dark:text-zinc-100"
          >
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          disabled={disabled}
          rows={rows}
          aria-invalid={error ? "true" : "false"}
          aria-describedby={error ? errorId : helperText ? helperId : undefined}
          className={`w-full bg-white dark:bg-zinc-900/90 text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 border rounded-xl p-3 text-sm font-normal focus:outline-none transition-all duration-150 disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-stone-100 dark:disabled:bg-zinc-900/50 disabled:text-stone-400 dark:disabled:text-zinc-500 disabled:border-stone-200 dark:disabled:border-zinc-800 resize-y ${borderFocusStyles} ${className}`.trim()}
          {...props}
        />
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

Textarea.displayName = "Textarea";
