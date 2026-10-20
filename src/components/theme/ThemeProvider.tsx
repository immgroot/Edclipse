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
  // Initialize state with server defaults to guarantee 100% hydration fidelity.
  // The inline pre-paint script in layout.tsx already set the correct DOM classes before first paint.
  const [theme, setThemeState] = useState<Theme>("system");
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("dark");
  const [hydrated, setHydrated] = useState(false);

  // Synchronize with stored preference and OS scheme on client mount
  useEffect(() => {
    let stored: Theme = "system";
    try {
      stored = parseTheme(localStorage.getItem("edclipse_theme"));
    } catch {
      // Graceful fallback if localStorage is disabled or throws (sandbox/private mode)
    }
    const osIsDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    setThemeState(stored);
    setResolvedTheme(resolveEffectiveTheme(stored, osIsDark));
    setHydrated(true);
  }, []);

  // Synchronize DOM with resolvedTheme once hydrated.
  // Guarded by `hydrated` to never overwrite the inline pre-paint script's accurate class on initial tick.
  useEffect(() => {
    if (hydrated) {
      applyThemeToDOM(resolvedTheme === "dark");
    }
  }, [resolvedTheme, hydrated]);

  // Live listener for OS theme changes:
  // Strictly active ONLY when appearance theme is explicitly set to "system" and component is hydrated.
  // Will NOT attach or override when an explicit "dark" or "light" preference is saved.
  useEffect(() => {
    if (typeof window === "undefined" || !hydrated || theme !== "system") return;

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleOSChange = (e: MediaQueryListEvent) => {
      const isDark = e.matches;
      const nextResolved: ResolvedTheme = isDark ? "dark" : "light";
      setResolvedTheme(nextResolved);
      applyThemeToDOM(isDark);
    };

    mediaQuery.addEventListener("change", handleOSChange);
    return () => mediaQuery.removeEventListener("change", handleOSChange);
  }, [theme, hydrated]);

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
