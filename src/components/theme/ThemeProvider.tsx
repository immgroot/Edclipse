"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

type Theme = "dark";

interface ThemeContextValue {
  theme: "dark";
  resolvedTheme: "dark";
  setTheme: (theme: string) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  resolvedTheme: "dark",
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    // Deterministically enforce dark theme class on document element
    const root = document.documentElement;
    root.classList.add("dark");
    root.classList.remove("light");
    // Clean up any stale local storage key
    try {
      localStorage.removeItem("edclipse_theme");
    } catch {}
  }, []);

  return (
    <ThemeContext.Provider value={{ theme: "dark", resolvedTheme: "dark", setTheme: () => {} }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
