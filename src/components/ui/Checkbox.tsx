import React, { forwardRef, useEffect, useRef, useState, useId } from "react";
import { Check, Minus } from "lucide-react";

export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: React.ReactNode;
  description?: React.ReactNode;
  helperText?: React.ReactNode;
  indeterminate?: boolean;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  (
    {
      label,
      description,
      helperText,
      indeterminate = false,
      checked,
      defaultChecked,
      disabled,
      className = "",
      id,
      onChange,
      ...props
    },
    ref
  ) => {
    const internalRef = useRef<HTMLInputElement | null>(null);
    const generatedId = useId();
    const checkboxId = id || generatedId;
    const descText = description || helperText;

    const isControlled = checked !== undefined;
    const [internalChecked, setInternalChecked] = useState<boolean>(Boolean(defaultChecked));
    const isChecked = isControlled ? Boolean(checked) : internalChecked;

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

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (!isControlled) {
        setInternalChecked(e.target.checked);
      }
      onChange?.(e);
    };

    return (
      <label
        htmlFor={checkboxId}
        className={`inline-flex items-start gap-3 select-none ${
          disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
        } ${className}`.trim()}
      >
        <div className="relative flex items-center justify-center mt-0.5">
          <input
            ref={setRefs}
            id={checkboxId}
            type="checkbox"
            checked={checked}
            defaultChecked={defaultChecked}
            disabled={disabled}
            onChange={handleChange}
            className="peer sr-only"
            {...props}
          />
          <div
            className={`w-4 h-4 rounded-md border transition-all duration-150 flex items-center justify-center ${
              indeterminate
                ? "bg-violet-700 dark:bg-violet-600 border-violet-700 dark:border-violet-600 text-white"
                : isChecked
                ? "bg-violet-700 dark:bg-violet-600 border-violet-700 dark:border-violet-600 text-white"
                : "bg-white dark:bg-zinc-900 border-stone-300 dark:border-zinc-700 hover:border-violet-500 peer-checked:bg-violet-700 dark:peer-checked:bg-violet-600 peer-checked:border-violet-700 dark:peer-checked:border-violet-600 peer-checked:text-white"
            } peer-focus-visible:ring-2 peer-focus-visible:ring-violet-600 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-white dark:peer-focus-visible:ring-offset-[#09090d]`}
            aria-hidden="true"
          >
            {indeterminate ? (
              <Minus className="w-3 h-3 stroke-[3]" />
            ) : (
              <Check className={`w-3 h-3 stroke-[3] ${isChecked ? "block" : "hidden peer-checked:block"}`} />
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

Checkbox.displayName = "Checkbox";
