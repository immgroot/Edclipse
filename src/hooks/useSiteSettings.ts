"use client";

import { useState, useEffect } from "react";
import { PublicSiteSettings, DEFAULT_SITE_SETTINGS } from "@/lib/site-settings";

let cachedSettings: PublicSiteSettings | null = null;
let activeFetchPromise: Promise<PublicSiteSettings> | null = null;

export function useSiteSettings() {
  const [settings, setSettings] = useState<PublicSiteSettings>(
    cachedSettings || DEFAULT_SITE_SETTINGS
  );
  const [isLoading, setIsLoading] = useState<boolean>(!cachedSettings);

  useEffect(() => {
    let isMounted = true;

    async function loadSettings() {
      if (cachedSettings) {
        setSettings(cachedSettings);
        setIsLoading(false);
      }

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
    }

    loadSettings();

    return () => {
      isMounted = false;
    };
  }, []);

  return { settings, isLoading };
}
