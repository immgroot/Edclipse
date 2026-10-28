"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type Theme = "dark";
export type ResolvedTheme = "dark";

interface ThemeContextValue {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: string) => void;
}

/**
 * Canonical theme parser.
 * Edclipse Classic is permanently Dark-Only. All inputs resolve strictly to "dark".
 */
export function parseTheme(_val?: unknown): Theme {
  return "dark";
}

/**
 * Resolves the effective visible theme.
 * Always returns "dark".
 */
export function resolveEffectiveTheme(_theme?: unknown, _osIsDark?: boolean): ResolvedTheme {
  return "dark";
}

/**
 * Applies dark class and color-scheme style to documentElement.
 */
export function applyThemeToDOM(_isDark: boolean = true): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.add("dark");
  root.classList.remove("light");
  root.style.colorScheme = "dark";
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  resolvedTheme: "dark",
  setTheme: () => {},
});

/**
 * Permanent Dark-Only Theme Provider for Edclipse Classic.
 * Light Mode and System theme switching are permanently deprecated.
 * Cleans up legacy localStorage keys on mount and guarantees dark rendering.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme] = useState<Theme>("dark");
  const [resolvedTheme] = useState<ResolvedTheme>("dark");

  useEffect(() => {
    // Purge any legacy theme preferences from storage
    try {
      localStorage.removeItem("edclipse_theme");
    } catch {
      // Graceful fallback if localStorage is disabled or throws in private browsing
    }
    applyThemeToDOM(true);
  }, []);

  const setTheme = (_newTheme: string) => {
    // No-op: Edclipse Classic is permanently Dark-Only.
    try {
      localStorage.removeItem("edclipse_theme");
    } catch {}
    applyThemeToDOM(true);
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
