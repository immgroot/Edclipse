"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type Theme = "dark" | "light" | "system";
export type ResolvedTheme = "dark" | "light";

interface ThemeContextValue {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "system",
  resolvedTheme: "dark",
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("system");
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("dark");

  // Synchronous resolution on initial mount — reads saved preference first to eliminate race conditions
  useEffect(() => {
    let activeTheme: Theme = "system";
    try {
      const stored = localStorage.getItem("edclipse_theme") as Theme | null;
      if (stored === "dark" || stored === "light" || stored === "system") {
        activeTheme = stored;
      }
    } catch {
      // Graceful fallback if localStorage is disabled or throws (sandbox/private mode)
    }

    setThemeState(activeTheme);

    const isDark =
      activeTheme === "dark" ||
      (activeTheme === "system" &&
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);

    const activeResolved: ResolvedTheme = isDark ? "dark" : "light";
    setResolvedTheme(activeResolved);

    // Ensure DOM classes strictly match the resolved preference
    if (typeof document !== "undefined") {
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
  }, []);

  // Live listener for OS theme changes when in "system" appearance mode
  useEffect(() => {
    if (typeof window === "undefined" || theme !== "system") return;

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleOSChange = (e: MediaQueryListEvent) => {
      const isDark = e.matches;
      setResolvedTheme(isDark ? "dark" : "light");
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
    };

    mediaQuery.addEventListener("change", handleOSChange);
    return () => mediaQuery.removeEventListener("change", handleOSChange);
  }, [theme]);

  // Cross-tab theme synchronization via storage event
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleStorage = (e: StorageEvent) => {
      if (e.key === "edclipse_theme" && e.newValue) {
        const val = e.newValue as Theme;
        if (val === "dark" || val === "light" || val === "system") {
          setThemeState(val);
          const isDark =
            val === "dark" ||
            (val === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
          setResolvedTheme(isDark ? "dark" : "light");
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
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const setTheme = (newTheme: Theme) => {
    setThemeState(newTheme);
    try {
      localStorage.setItem("edclipse_theme", newTheme);
    } catch {
      // Graceful degradation when localStorage is unavailable
    }

    const isDark =
      newTheme === "dark" ||
      (newTheme === "system" &&
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);

    const activeResolved: ResolvedTheme = isDark ? "dark" : "light";
    setResolvedTheme(activeResolved);

    if (typeof document !== "undefined") {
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
