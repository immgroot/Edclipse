"use client";

import React, { useEffect, useState } from "react";
import { Sun, Moon, Laptop } from "lucide-react";
import { useTheme } from "./ThemeProvider";

interface ThemeToggleProps {
  size?: "sm" | "md";
  className?: string;
  showSystem?: boolean;
}

/**
 * Universal Edclipse Theme Switcher
 * Switches between Light Mode, Dark Mode, and System appearance.
 * Fully styled for Light and Dark modes with verified contrast.
 */
export function ThemeToggle({
  size = "md",
  className = "",
  showSystem = true,
}: ThemeToggleProps) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const iconSize = size === "sm" ? 14 : 16;
  const btnSize = size === "sm" ? "h-7 px-2" : "h-8 px-2.5";

  if (!mounted) {
    return <div className={`rounded-lg bg-transparent ${btnSize} ${className}`} />;
  }

  const cycleTheme = () => {
    if (showSystem) {
      if (theme === "dark") setTheme("light");
      else if (theme === "light") setTheme("system");
      else setTheme("dark");
    } else {
      setTheme(resolvedTheme === "dark" ? "light" : "dark");
    }
  };

  const getLabel = () => {
    if (theme === "system") return "System (Auto)";
    if (theme === "light") return "Light Theme";
    return "Dark Theme";
  };

  return (
    <button
      type="button"
      onClick={cycleTheme}
      className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-zinc-700/80 bg-white dark:bg-zinc-900/90 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:text-slate-950 dark:hover:text-white transition-all focus:outline-none focus:ring-2 focus:ring-violet-500/50 shadow-xs cursor-pointer select-none ${btnSize} ${className}`}
      title={`Current: ${getLabel()} — Click to cycle (Light / System / Dark)`}
      aria-label={`Toggle theme appearance. Currently ${getLabel()}`}
    >
      {theme === "system" ? (
        <Laptop size={iconSize} className="text-violet-600 dark:text-violet-400 shrink-0" />
      ) : resolvedTheme === "light" ? (
        <Sun size={iconSize} className="text-amber-600 dark:text-amber-400 shrink-0" />
      ) : (
        <Moon size={iconSize} className="text-violet-600 dark:text-violet-400 shrink-0" />
      )}
      <span className="text-[11px] font-semibold uppercase tracking-wider font-mono text-slate-700 dark:text-zinc-300 hidden sm:inline">
        {theme}
      </span>
    </button>
  );
}

export default ThemeToggle;
