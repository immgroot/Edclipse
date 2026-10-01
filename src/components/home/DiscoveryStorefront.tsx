"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { SessionUser } from "@/lib/types";
import {
  HomepageConfig,
  HomepageSection,
  normalizeHomepageConfig,
} from "@/lib/homepage-config";
import {
  evaluateSectionAudience,
  HydratedUserAudienceContext,
} from "@/lib/audience-engine";
import { usePlatformStateSync } from "@/lib/state-sync";
import { SectionRenderer } from "./builder/SectionRenderer";

interface DiscoveryStorefrontProps {
  user?: (SessionUser & HydratedUserAudienceContext) | SessionUser | any | null;
  initialCourses?: any[];
  config: HomepageConfig;
}

export function DiscoveryStorefront({
  user,
  initialCourses = [],
  config: rawConfig,
}: DiscoveryStorefrontProps) {
  // Normalize config to Schema v1 with builder sections
  const config = useMemo(() => normalizeHomepageConfig(rawConfig), [rawConfig]);

  const [courses, setCourses] = useState<any[]>(initialCourses);
  const [tiers, setTiers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(initialCourses.length === 0);

  // Fetch live course catalog
  const loadCourses = useCallback(async () => {
    try {
      const res = await fetch("/api/courses", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setCourses(data.courses || []);
      }
    } catch (err) {
      console.error("[DiscoveryStorefront] Failed to load courses:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Fetch active membership tiers for comparison / promotion blocks
  const loadTiers = useCallback(async () => {
    try {
      const res = await fetch("/api/membership/tiers", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setTiers(data.tiers || []);
      }
    } catch (err) {
      console.error("[DiscoveryStorefront] Failed to load tiers:", err);
    }
  }, []);

  useEffect(() => {
    loadCourses();
    loadTiers();
  }, [loadCourses, loadTiers]);

  // Hook into platform state synchronization bus:
  // When a course is purchased, allowance redeemed, membership subscribed, or homepage published,
  // dynamically re-fetch without requiring full browser window.location.reload()!
  usePlatformStateSync((event) => {
    console.log("[DiscoveryStorefront] Received platform state sync event:", event.type);
    loadCourses();
    loadTiers();
  });

  // Evaluate audience and emptyHide rules for each section
  const visibleSections = useMemo(() => {
    if (!config.sections || !Array.isArray(config.sections)) return [];

    return [...config.sections]
      .filter((sec: HomepageSection) => {
        // Disabled sections are hidden in live mode
        if (!sec.enabled) return false;

        // Evaluate authoritative audience rules
        const evalResult = evaluateSectionAudience(sec.audience, user);
        if (!evalResult.visible) return false;

        // Empty state hiding rules
        if (sec.emptyHide) {
          if (sec.type === "COURSE_COLLECTION" && courses.length === 0 && !isLoading) {
            return false;
          }
          if (
            sec.type === "HERO_CAROUSEL" &&
            (!sec.hero?.slides || sec.hero.slides.length === 0)
          ) {
            return false;
          }
          if (sec.type === "MEMBERSHIP_COMPARISON" && tiers.length === 0) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => a.order - b.order);
  }, [config.sections, user, courses, tiers, isLoading]);

  return (
    <div className="w-full flex flex-col space-y-8 sm:space-y-12">
      {visibleSections.map((section) => (
        <SectionRenderer
          key={section.id}
          section={section}
          user={user}
          courses={courses}
          activeTiers={tiers}
          isEditor={false}
        />
      ))}
    </div>
  );
}
