"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type Theme = "dark" | "light" | "system";
export type ResolvedTheme = "dark" | "light";

interface ThemeContextValue {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: Theme) => void;
}

/**
 * Canonical theme parser.
 * Strict parser ensuring only approved theme strings are accepted.
 * Missing, undefined, null, empty, or invalid stored values safely default to "system".
 */
export function parseTheme(val: unknown): Theme {
  if (val === "dark" || val === "light" || val === "system") {
    return val;
  }
  return "system";
}

/**
 * Resolves the effective visible theme ("dark" or "light") given the active
 * theme preference and the host operating system's color scheme.
 */
export function resolveEffectiveTheme(theme: Theme, osIsDark: boolean): ResolvedTheme {
  if (theme === "dark") return "dark";
  if (theme === "light") return "light";
  return osIsDark ? "dark" : "light";
}

/**
 * Applies dark/light class and color-scheme style to documentElement.
 */
export function applyThemeToDOM(isDark: boolean): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (isDark) {
    root.classList.add("dark");
    root.classList.remove("light");
    root.style.colorScheme = "dark";
  } else {
    root.classList.remove("dark");
    root.classList.add("light");
    root.style.colorScheme = "light";
  }
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "system",
  resolvedTheme: "dark",
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Synchronous client-side lazy state initialization:
  // Evaluates saved user preference and OS media query on the initial client render tick.
  // Prevents any temporary theme reversal or race conditions during hydration.
  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof window === "undefined") return "system";
    try {
      return parseTheme(localStorage.getItem("edclipse_theme"));
    } catch {
      return "system";
    }
  });

  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() => {
    if (typeof window === "undefined") return "dark";
    try {
      const active = parseTheme(localStorage.getItem("edclipse_theme"));
      const osIsDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      return resolveEffectiveTheme(active, osIsDark);
    } catch {
      return "dark";
    }
  });

  // Ensure DOM is strictly in sync with resolvedTheme on mount and whenever resolvedTheme changes
  useEffect(() => {
    applyThemeToDOM(resolvedTheme === "dark");
  }, [resolvedTheme]);

  // Live listener for OS theme changes:
  // Strictly active ONLY when appearance theme is explicitly set to "system".
  // Because `theme` is initialized synchronously from localStorage on mount,
  // this listener will NOT execute or override when an explicit "dark" or "light" preference is saved.
  useEffect(() => {
    if (typeof window === "undefined" || theme !== "system") return;

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleOSChange = (e: MediaQueryListEvent) => {
      const isDark = e.matches;
      const nextResolved: ResolvedTheme = isDark ? "dark" : "light";
      setResolvedTheme(nextResolved);
      applyThemeToDOM(isDark);
    };

    mediaQuery.addEventListener("change", handleOSChange);
    return () => mediaQuery.removeEventListener("change", handleOSChange);
  }, [theme]);

  // Cross-tab theme synchronization via storage event
  // Handles explicit values, cleared storage (removeItem), or corrupted/invalid values consistently.
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleStorage = (e: StorageEvent) => {
      if (e.key === "edclipse_theme") {
        const nextTheme = parseTheme(e.newValue);
        setThemeState(nextTheme);

        const osIsDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
        const nextResolved = resolveEffectiveTheme(nextTheme, osIsDark);
        setResolvedTheme(nextResolved);
        applyThemeToDOM(nextResolved === "dark");
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const setTheme = (newTheme: Theme) => {
    const validTheme = parseTheme(newTheme);
    setThemeState(validTheme);
    try {
      localStorage.setItem("edclipse_theme", validTheme);
    } catch {
      // Graceful degradation when localStorage is unavailable
    }

    const osIsDark =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    const nextResolved = resolveEffectiveTheme(validTheme, osIsDark);
    setResolvedTheme(nextResolved);
    applyThemeToDOM(nextResolved === "dark");
  };

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
