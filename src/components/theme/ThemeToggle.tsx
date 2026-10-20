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

  if (!mounted) {
    return <div className={`w-8 h-8 rounded-lg bg-transparent ${className}`} />;
  }

  const iconSize = size === "sm" ? 14 : 16;
  const btnSize = size === "sm" ? "h-7 px-2" : "h-8 px-2.5";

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
    if (theme === "system") return "System Theme";
    if (theme === "light") return "Light Theme";
    return "Dark Theme";
  };

  return (
    <button
      type="button"
      onClick={cycleTheme}
      className={`inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-surface hover:bg-elevated text-zinc-400 hover:text-zinc-100 transition-colors focus:outline-none focus:ring-2 focus:ring-violet-500/50 ${btnSize} ${className}`}
      title={`Active: ${getLabel()} (Click to cycle)`}
      aria-label={`Toggle theme. Current: ${getLabel()}`}
    >
      {theme === "system" ? (
        <Laptop size={iconSize} className="text-violet-400" />
      ) : resolvedTheme === "light" ? (
        <Sun size={iconSize} className="text-amber-500" />
      ) : (
        <Moon size={iconSize} className="text-violet-400" />
      )}
      <span className="text-[11px] font-medium capitalize font-mono hidden sm:inline">
        {theme}
      </span>
    </button>
  );
}

export default ThemeToggle;
