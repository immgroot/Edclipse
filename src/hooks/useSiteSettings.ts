"use client";

import { useState, useEffect, useCallback } from "react";
import { PublicSiteSettings, DEFAULT_SITE_SETTINGS } from "@/lib/site-settings";

let cachedSettings: PublicSiteSettings | null = null;
let activeFetchPromise: Promise<PublicSiteSettings> | null = null;

/**
 * Invalidates client-side cached site settings and feature flags,
 * notifying all mounted components across tabs and windows.
 */
export function invalidateSiteSettingsCache(): void {
  cachedSettings = null;
  activeFetchPromise = null;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("edclipse:settings-invalidated"));
  }
}

export function useSiteSettings() {
  const [settings, setSettings] = useState<PublicSiteSettings>(
    cachedSettings || DEFAULT_SITE_SETTINGS
  );
  const [isLoading, setIsLoading] = useState<boolean>(!cachedSettings);

  const fetchFreshSettings = useCallback(async (isMounted: boolean) => {
    if (!activeFetchPromise) {
      activeFetchPromise = fetch("/api/settings", { cache: "no-store" })
        .then(async (res) => {
          if (res.ok) {
            const data = await res.json();
            cachedSettings = data;
            return data;
          }
          return DEFAULT_SITE_SETTINGS;
        })
        .catch((err) => {
          console.error("Failed to load site settings:", err);
          return DEFAULT_SITE_SETTINGS;
        })
        .finally(() => {
          activeFetchPromise = null;
        });
    }

    try {
      const result = await activeFetchPromise;
      if (isMounted) {
        setSettings(result);
        setIsLoading(false);
      }
    } catch {
      if (isMounted) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    if (cachedSettings) {
      setSettings(cachedSettings);
      setIsLoading(false);
    }

    fetchFreshSettings(isMounted);

    const handleInvalidation = () => {
      cachedSettings = null;
      activeFetchPromise = null;
      if (isMounted) {
        fetchFreshSettings(isMounted);
      }
    };

    window.addEventListener("edclipse:settings-invalidated", handleInvalidation);

    return () => {
      isMounted = false;
      window.removeEventListener("edclipse:settings-invalidated", handleInvalidation);
    };
  }, [fetchFreshSettings]);

  const isFeatureEnabled = useCallback(
    (key: string, defaultVal: boolean = true): boolean => {
      if (key === "feature.google_player") return false;
      if (!settings?.features) return defaultVal;
      return settings.features[key] !== undefined ? Boolean(settings.features[key]) : defaultVal;
    },
    [settings?.features]
  );

  return { settings, isLoading, isFeatureEnabled, reloadSettings: invalidateSiteSettingsCache };
}
