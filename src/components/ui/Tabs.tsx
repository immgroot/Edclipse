import React, { createContext, useContext, useRef, useId } from "react";

export interface TabItem {
  id: string;
  label: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  disabled?: boolean;
}

export interface TabsContextValue {
  activeId: string;
  prefix: string;
  onChange: (id: string) => void;
}

export const TabsContext = createContext<TabsContextValue | null>(null);

export function useTabsContext(): TabsContextValue | null {
  return useContext(TabsContext);
}

export interface TabsContainerProps {
  value: string;
  onChange: (id: string) => void;
  idPrefix?: string;
  children?: React.ReactNode;
  className?: string;
}

/**
 * TabsContainer coordinates active tab state and unique ID prefixing
 * across child Tabs and TabPanels via React Context.
 */
export const TabsContainer: React.FC<TabsContainerProps> = ({
  value,
  onChange,
  idPrefix,
  children,
  className = "",
}) => {
  const generatedId = useId();
  const prefix = idPrefix || generatedId;

  return (
    <TabsContext.Provider value={{ activeId: value, prefix, onChange }}>
      <div className={className}>{children}</div>
    </TabsContext.Provider>
  );
};

export interface TabsProps {
  items: TabItem[];
  activeId?: string;
  onChange?: (id: string) => void;
  className?: string;
  fullWidth?: boolean;
  size?: "sm" | "md";
  idPrefix?: string;
  "aria-label"?: string;
}

// Exported WAI-ARIA tab navigation helpers
export function getNextEnabledIndex(items: TabItem[], startIndex: number, direction: 1 | -1 = 1): number {
  let curr = startIndex;
  for (let i = 0; i < items.length; i++) {
    curr = (curr + direction + items.length) % items.length;
    if (!items[curr].disabled) {
      return curr;
    }
  }
  return startIndex;
}

export function getPrevEnabledIndex(items: TabItem[], startIndex: number): number {
  return getNextEnabledIndex(items, startIndex, -1);
}

export function getFirstEnabledIndex(items: TabItem[]): number {
  for (let i = 0; i < items.length; i++) {
    if (!items[i].disabled) return i;
  }
  return 0;
}

export function getLastEnabledIndex(items: TabItem[]): number {
  for (let i = items.length - 1; i >= 0; i--) {
    if (!items[i].disabled) return i;
  }
  return items.length - 1;
}

export const Tabs: React.FC<TabsProps> = ({
  items,
  activeId: explicitActiveId,
  onChange: explicitOnChange,
  className = "",
  fullWidth = false,
  size = "md",
  idPrefix: explicitPrefix,
  "aria-label": ariaLabel,
}) => {
  const context = useContext(TabsContext);
  const activeId = explicitActiveId ?? context?.activeId ?? (items[0]?.id || "");
  const onChange = explicitOnChange ?? context?.onChange ?? (() => {});
  const prefix = explicitPrefix || context?.prefix || "tabset";
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Ensure exactly one enabled tab receives tabIndex={0} for roving keyboard navigation
  const activeIndex = items.findIndex((t) => t.id === activeId);
  const focusableIndex =
    activeIndex !== -1 && !items[activeIndex].disabled
      ? activeIndex
      : getFirstEnabledIndex(items);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let targetIndex: number | null = null;

    if (e.key === "ArrowRight") {
      targetIndex = getNextEnabledIndex(items, index, 1);
    } else if (e.key === "ArrowLeft") {
      targetIndex = getNextEnabledIndex(items, index, -1);
    } else if (e.key === "Home") {
      targetIndex = getFirstEnabledIndex(items);
    } else if (e.key === "End") {
      targetIndex = getLastEnabledIndex(items);
    }

    if (targetIndex !== null && targetIndex !== index) {
      e.preventDefault();
      const targetTab = items[targetIndex];
      onChange(targetTab.id);
      tabRefs.current[targetIndex]?.focus();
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
      aria-label={ariaLabel}
      className={`inline-flex items-center bg-stone-100 dark:bg-zinc-900/90 p-1 rounded-xl border border-stone-200/90 dark:border-zinc-800 select-none ${
        fullWidth ? "w-full flex" : ""
      } ${className}`.trim()}
    >
      {items.map((tab, idx) => {
        const isActive = tab.id === activeId;
        const tabElementId = `${prefix}-tab-${tab.id}`;
        const panelElementId = `${prefix}-panel-${tab.id}`;
        const isFocusable = idx === focusableIndex;

        return (
          <button
            key={tab.id}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            role="tab"
            type="button"
            id={tabElementId}
            aria-selected={isActive}
            aria-controls={panelElementId}
            tabIndex={isFocusable ? 0 : -1}
            disabled={tab.disabled}
            aria-disabled={tab.disabled ? "true" : undefined}
            onClick={() => {
              if (!tab.disabled) {
                onChange(tab.id);
              }
            }}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`inline-flex items-center justify-center font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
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

export interface TabPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  tabId: string;
  activeId?: string;
  idPrefix?: string;
}

export const TabPanel: React.FC<TabPanelProps> = ({
  tabId,
  activeId: explicitActiveId,
  idPrefix: explicitPrefix,
  children,
  className = "",
  id,
  "aria-labelledby": ariaLabelledBy,
  ...props
}) => {
  const context = useContext(TabsContext);
  const activeId = explicitActiveId ?? context?.activeId ?? "";
  const prefix = explicitPrefix || context?.prefix || "tabset";
  const isSelected = tabId === activeId;

  const tabElementId = ariaLabelledBy || `${prefix}-tab-${tabId}`;
  const panelElementId = id || `${prefix}-panel-${tabId}`;

  return (
    <div
      role="tabpanel"
      id={panelElementId}
      aria-labelledby={tabElementId}
      hidden={!isSelected}
      tabIndex={0}
      className={`focus:outline-none ${className}`.trim()}
      {...props}
    >
      {isSelected ? children : null}
    </div>
  );
};
