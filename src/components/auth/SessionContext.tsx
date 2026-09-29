"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { SessionUser } from "@/lib/types";

interface SessionContextType {
  user: SessionUser | null;
  isLoading: boolean;
  refreshSession: () => Promise<void>;
  setUser: (user: SessionUser | null) => void;
}

const SessionContext = createContext<SessionContextType>({
  user: null,
  isLoading: true,
  refreshSession: async () => {},
  setUser: () => {},
});

const SESSION_STORAGE_KEY = "edclipse_cached_session";

export function SessionProvider({
  children,
  initialUser = null,
}: {
  children: React.ReactNode;
  initialUser?: SessionUser | null;
}) {
  const [user, setUserState] = useState<SessionUser | null>(initialUser);
  const [isLoading, setIsLoading] = useState<boolean>(!initialUser);

  // Synchronize state and optional fast sessionStorage cache for zero-flicker transitions
  const setUser = useCallback((newUser: SessionUser | null) => {
    setUserState(newUser);
    if (typeof window !== "undefined") {
      try {
        if (newUser) {
          sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(newUser));
        } else {
          sessionStorage.removeItem(SESSION_STORAGE_KEY);
        }
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user || null);
      } else {
        setUser(null);
      }
    } catch {
      // Keep existing cached user on temporary network hiccups
    } finally {
      setIsLoading(false);
    }
  }, [setUser]);

  // Initial load: check sessionStorage first for instantaneous client hydration, then verify with server
  useEffect(() => {
    if (initialUser) {
      setUser(initialUser);
      setIsLoading(false);
      return;
    }

    if (typeof window !== "undefined") {
      try {
        const cached = sessionStorage.getItem(SESSION_STORAGE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && parsed.id) {
            setUserState(parsed);
            setIsLoading(false);
          }
        }
      } catch {
        // Ignore cache parsing error
      }
    }

    refreshSession();
  }, [initialUser, refreshSession, setUser]);

  // Listen for storage / logout events across tabs
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === SESSION_STORAGE_KEY) {
        if (e.newValue) {
          try {
            setUserState(JSON.parse(e.newValue));
          } catch {}
        } else {
          setUserState(null);
        }
      }
    };

    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  return (
    <SessionContext.Provider value={{ user, isLoading, refreshSession, setUser }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  return useContext(SessionContext);
}
