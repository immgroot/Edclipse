import React, { forwardRef, useEffect, useRef } from "react";
import { Check, Minus } from "lucide-react";

export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: React.ReactNode;
  description?: React.ReactNode;
  indeterminate?: boolean;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  (
    {
      label,
      description,
      indeterminate = false,
      checked,
      disabled,
      className = "",
      id,
      ...props
    },
    ref
  ) => {
    const internalRef = useRef<HTMLInputElement | null>(null);
    const checkboxId = id || (typeof label === "string" ? label.toLowerCase().replace(/[^a-z0-9]/g, "-") : undefined);

    useEffect(() => {
      if (internalRef.current) {
        internalRef.current.indeterminate = indeterminate;
      }
    }, [indeterminate]);

    const setRefs = (element: HTMLInputElement | null) => {
      internalRef.current = element;
      if (typeof ref === "function") {
        ref(element);
      } else if (ref) {
        ref.current = element;
      }
    };

    const isChecked = Boolean(checked);

    return (
      <label
        htmlFor={checkboxId}
        className={`inline-flex items-start gap-3 select-none ${
          disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"
        } ${className}`.trim()}
      >
        <div className="relative flex items-center justify-center mt-0.5">
          <input
            ref={setRefs}
            id={checkboxId}
            type="checkbox"
            checked={checked}
            disabled={disabled}
            className="peer sr-only"
            {...props}
          />
          <div
            className={`w-4 h-4 rounded-md border transition-all duration-150 flex items-center justify-center ${
              isChecked || indeterminate
                ? "bg-violet-600 border-violet-600 text-white"
                : "bg-white dark:bg-zinc-900 border-stone-300 dark:border-zinc-700 hover:border-violet-400"
            } peer-focus-visible:ring-2 peer-focus-visible:ring-violet-500 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-white dark:peer-focus-visible:ring-offset-[#09090d]`}
            aria-hidden="true"
          >
            {indeterminate ? (
              <Minus className="w-3 h-3 stroke-[3]" />
            ) : isChecked ? (
              <Check className="w-3 h-3 stroke-[3]" />
            ) : null}
          </div>
        </div>
        {(label || description) && (
          <div className="text-xs leading-normal">
            {label && (
              <span className="font-medium text-stone-900 dark:text-zinc-100 block">
                {label}
              </span>
            )}
            {description && (
              <span className="text-stone-500 dark:text-zinc-400 block mt-0.5">
                {description}
              </span>
            )}
          </div>
        )}
      </label>
    );
  }
);

Checkbox.displayName = "Checkbox";
