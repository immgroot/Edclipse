import React from "react";

export interface TabItem {
  id: string;
  label: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  disabled?: boolean;
}

export interface TabsProps {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  className?: string;
  fullWidth?: boolean;
  size?: "sm" | "md";
}

export const Tabs: React.FC<TabsProps> = ({
  items,
  activeId,
  onChange,
  className = "",
  fullWidth = false,
  size = "md",
}) => {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex = -1;
    if (e.key === "ArrowRight") {
      nextIndex = (index + 1) % items.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (index - 1 + items.length) % items.length;
    }

    if (nextIndex >= 0) {
      e.preventDefault();
      const target = items[nextIndex];
      if (!target.disabled) {
        onChange(target.id);
      }
    }
  };

  const sizeStyles = {
    sm: "h-8 px-3 text-xs gap-1.5 rounded-lg",
    md: "h-10 px-4 text-xs sm:text-sm gap-2 rounded-lg", // >= 40px touch target
  };

  return (
    <div
      role="tablist"
      aria-orientation="horizontal"
      className={`inline-flex items-center bg-stone-100 dark:bg-zinc-900/90 p-1 rounded-xl border border-stone-200/90 dark:border-zinc-800 select-none ${
        fullWidth ? "w-full flex" : ""
      } ${className}`.trim()}
    >
      {items.map((tab, idx) => {
        const isActive = tab.id === activeId;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={isActive}
            aria-controls={`panel-${tab.id}`}
            id={`tab-${tab.id}`}
            tabIndex={isActive ? 0 : -1}
            disabled={tab.disabled}
            onClick={() => !tab.disabled && onChange(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`inline-flex items-center justify-center font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 disabled:opacity-40 disabled:cursor-not-allowed ${
              sizeStyles[size]
            } ${fullWidth ? "flex-1" : ""} ${
              isActive
                ? "bg-white dark:bg-zinc-800 text-stone-900 dark:text-zinc-100 shadow-xs font-semibold"
                : "text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200 hover:bg-white/50 dark:hover:bg-zinc-800/50"
            }`}
          >
            {tab.icon && (
              <span className="shrink-0 inline-flex items-center" aria-hidden="true">
                {tab.icon}
              </span>
            )}
            <span>{tab.label}</span>
            {tab.badge && <span className="shrink-0 ml-1">{tab.badge}</span>}
          </button>
        );
      })}
    </div>
  );
};
