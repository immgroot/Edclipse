import React, { forwardRef, useState, useEffect, useRef, useId } from "react";

export interface RadioProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: React.ReactNode;
  description?: React.ReactNode;
  helperText?: React.ReactNode;
}

// Module-level registry for coordinating uncontrolled radio groups sharing the same name
type RadioGroupListener = () => void;
const radioGroupRegistry = new Map<string, Set<RadioGroupListener>>();

function registerRadio(name: string, listener: RadioGroupListener): () => void {
  let set = radioGroupRegistry.get(name);
  if (!set) {
    set = new Set();
    radioGroupRegistry.set(name, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) {
      radioGroupRegistry.delete(name);
    }
  };
}

function notifyRadioGroup(name: string) {
  const set = radioGroupRegistry.get(name);
  if (set) {
    set.forEach((listener) => {
      try {
        listener();
      } catch {
        // Safe listener execution
      }
    });
  }
}

export const Radio = forwardRef<HTMLInputElement, RadioProps>(
  (
    {
      label,
      description,
      helperText,
      checked,
      defaultChecked,
      disabled,
      className = "",
      id,
      name,
      onChange,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const radioId = id || generatedId;
    const isControlled = checked !== undefined;
    const innerRef = useRef<HTMLInputElement | null>(null);

    const [internalChecked, setInternalChecked] = useState<boolean>(Boolean(defaultChecked));
    const isChecked = isControlled ? Boolean(checked) : internalChecked;
    const descText = description || helperText;

    const setRefs = (el: HTMLInputElement | null) => {
      innerRef.current = el;
      if (typeof ref === "function") {
        ref(el);
      } else if (ref) {
        ref.current = el;
      }
    };

    const syncFromInput = () => {
      if (innerRef.current) {
        setInternalChecked(innerRef.current.checked);
      }
    };

    // Keep internalChecked in sync with group siblings sharing the same name
    useEffect(() => {
      if (isControlled || !name) return;
      return registerRadio(name, syncFromInput);
    }, [name, isControlled]);

    // Native DOM change listener to capture programmatic or synthesized group events
    useEffect(() => {
      const input = innerRef.current;
      if (!input || isControlled) return;

      const handleNativeChange = () => {
        if (disabled) return;
        syncFromInput();
        if (name) {
          notifyRadioGroup(name);
        }
      };

      input.addEventListener("change", handleNativeChange);
      return () => {
        input.removeEventListener("change", handleNativeChange);
      };
    }, [name, isControlled, disabled]);

    // Form reset synchronization
    useEffect(() => {
      const form = innerRef.current?.form;
      if (!form || isControlled) return;

      const handleReset = () => {
        setTimeout(() => {
          if (innerRef.current) {
            innerRef.current.checked = Boolean(defaultChecked);
          }
          setInternalChecked(Boolean(defaultChecked));
          if (name) {
            notifyRadioGroup(name);
          }
        }, 0);
      };

      form.addEventListener("reset", handleReset);
      return () => {
        form.removeEventListener("reset", handleReset);
      };
    }, [name, isControlled, defaultChecked]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (disabled) return;
      if (!isControlled) {
        syncFromInput();
        if (name) {
          notifyRadioGroup(name);
        }
      }
      onChange?.(e);
    };

    return (
      <label
        htmlFor={radioId}
        className={`inline-flex items-start gap-3 select-none ${
          disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
        } ${className}`.trim()}
      >
        <div className="relative flex items-center justify-center mt-0.5">
          <input
            ref={setRefs}
            id={radioId}
            type="radio"
            name={name}
            checked={checked}
            defaultChecked={defaultChecked}
            disabled={disabled}
            onChange={handleChange}
            className="peer sr-only"
            {...props}
          />
          <div
            data-state={isChecked ? "checked" : "unchecked"}
            data-checked={isChecked ? "true" : "false"}
            className={`w-4 h-4 rounded-full border transition-all duration-150 flex items-center justify-center ${
              isChecked
                ? "border-violet-700 dark:border-violet-600 bg-white dark:bg-zinc-900"
                : "bg-white dark:bg-zinc-900 border-stone-300 dark:border-zinc-700 hover:border-violet-500 peer-checked:border-violet-700 dark:peer-checked:border-violet-600"
            } peer-focus-visible:ring-2 peer-focus-visible:ring-violet-600 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-white dark:peer-focus-visible:ring-offset-[#09090d]`}
            aria-hidden="true"
          >
            <span
              data-state={isChecked ? "checked" : "unchecked"}
              className={`w-2 h-2 rounded-full bg-violet-700 dark:bg-violet-600 transition-transform duration-150 ${
                isChecked ? "scale-100" : "scale-0 peer-checked:scale-100"
              }`}
            />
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
