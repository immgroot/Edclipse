import React, { forwardRef, useId } from "react";

export interface RadioProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: React.ReactNode;
  description?: React.ReactNode;
  helperText?: React.ReactNode;
}

export const Radio = forwardRef<HTMLInputElement, RadioProps>(
  (
    {
      label,
      description,
      helperText,
      checked,
      disabled,
      className = "",
      id,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const radioId = id || generatedId;
    const isChecked = Boolean(checked);
    const descText = description || helperText;

    return (
      <label
        htmlFor={radioId}
        className={`inline-flex items-start gap-3 select-none ${
          disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
        } ${className}`.trim()}
      >
        <div className="relative flex items-center justify-center mt-0.5">
          <input
            ref={ref}
            id={radioId}
            type="radio"
            checked={checked}
            disabled={disabled}
            className="peer sr-only"
            {...props}
          />
          <div
            className={`w-4 h-4 rounded-full border transition-all duration-150 flex items-center justify-center ${
              isChecked
                ? "border-violet-700 dark:border-violet-600 bg-white dark:bg-zinc-900"
                : "bg-white dark:bg-zinc-900 border-stone-300 dark:border-zinc-700 hover:border-violet-500"
            } peer-focus-visible:ring-2 peer-focus-visible:ring-violet-600 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-white dark:peer-focus-visible:ring-offset-[#09090d]`}
            aria-hidden="true"
          >
            {isChecked && (
              <span className="w-2 h-2 rounded-full bg-violet-700 dark:bg-violet-600" />
            )}
          </div>
        </div>
        {(label || descText) && (
          <div className="text-xs leading-normal">
            {label && (
              <span className="font-medium text-stone-900 dark:text-zinc-100 block">
                {label}
              </span>
            )}
            {descText && (
              <span className="text-stone-500 dark:text-zinc-400 block mt-0.5">
                {descText}
              </span>
            )}
          </div>
        )}
      </label>
    );
  }
);

Radio.displayName = "Radio";
