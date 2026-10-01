"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Compass, ArrowRight, Layers, BookOpen, Shield, Cpu, Code2, Cloud, Database } from "lucide-react";
import { SpecializedTracksConfig } from "@/lib/homepage-builder-types";

interface TrackItem {
  id: string;
  title: string;
  slug: string;
  description?: string | null;
  icon?: string | null;
  color?: string | null;
  trackCourses?: Array<{ course: { id: string; title: string } }>;
  coursesCount?: number;
}

interface SpecializedTracksSectionProps {
  config?: SpecializedTracksConfig;
  section?: any;
  sectionTitle?: string;
  sectionEyebrow?: string;
  sectionDescription?: string;
  isEditor?: boolean;
}

export function SpecializedTracksSection({
  config: propConfig,
  section,
  sectionTitle: propTitle,
  sectionEyebrow = "Curated Learning Paths",
  sectionDescription: propDesc,
  isEditor = false,
}: SpecializedTracksSectionProps) {
  const config = propConfig || section?.tracks || section?.tracksConfig;
  const sectionTitle = propTitle || section?.title || "Specialized Engineering Tracks";
  const sectionDescription = propDesc || section?.subtitle || "Structured step-by-step master tracks designed to take you from foundational concepts to production mastery.";
  const [tracks, setTracks] = useState<TrackItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadTracks() {
      try {
        const res = await fetch("/api/tracks", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          setTracks(data.tracks || []);
        }
      } catch {
        // Fallback
      } finally {
        setIsLoading(false);
      }
    }
    loadTracks();
  }, []);

  const displayedTracks = React.useMemo(() => {
    if (config?.source === "MANUAL" && config.selectedTrackIds && config.selectedTrackIds.length > 0) {
      const idSet = new Set(config.selectedTrackIds);
      return tracks.filter((t) => idSet.has(t.id));
    }
    return tracks;
  }, [tracks, config]);

  if (displayedTracks.length === 0 && !isLoading) {
    if (!isEditor) return null;
    return (
      <div className="py-8 text-center text-xs text-zinc-500 bg-zinc-950/40 rounded-xl border border-zinc-800">
        No specialized tracks configured or published.
      </div>
    );
  }

  const getTrackIcon = (iconName?: string | null) => {
    switch (iconName?.toLowerCase()) {
      case "shield":
      case "security":
        return <Shield className="w-5 h-5 text-violet-400" />;
      case "cpu":
      case "ai":
        return <Cpu className="w-5 h-5 text-indigo-400" />;
      case "code":
      case "dev":
        return <Code2 className="w-5 h-5 text-emerald-400" />;
      case "cloud":
      case "devops":
        return <Cloud className="w-5 h-5 text-sky-400" />;
      case "database":
      case "data":
        return <Database className="w-5 h-5 text-amber-400" />;
      default:
        return <Compass className="w-5 h-5 text-violet-400" />;
    }
  };

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          {sectionEyebrow && (
            <p className="text-xs font-bold uppercase tracking-wider text-violet-400 mb-1">
              {sectionEyebrow}
            </p>
          )}
          {sectionTitle && (
            <h2 className="text-xl sm:text-2xl font-bold text-zinc-100 tracking-tight">
              {sectionTitle}
            </h2>
          )}
          {sectionDescription && (
            <p className="text-xs sm:text-sm text-zinc-400 mt-1 max-w-2xl">
              {sectionDescription}
            </p>
          )}
        </div>

        {config?.showViewAllCta !== false && (
          <Link
            href="/courses"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-400 hover:text-violet-300 transition-colors shrink-0"
          >
            <span>Browse All Tracks</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      {/* Grid Layout */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {displayedTracks.map((track) => {
          const count = track.coursesCount ?? track.trackCourses?.length ?? 0;

          return (
            <Link
              key={track.id}
              href={`/courses?track=${track.slug}`}
              className="p-5 rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-zinc-800/80 hover:border-violet-500/40 shadow-lg transition-all duration-200 group flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="p-2.5 rounded-xl bg-violet-950/60 border border-violet-800/40 group-hover:scale-105 transition-transform">
                    {getTrackIcon(track.icon)}
                  </div>
                  {config?.showCourseCount !== false && count > 0 && (
                    <span className="text-[11px] font-medium text-zinc-400 bg-zinc-800/80 px-2 py-0.5 rounded-md">
                      {count} {count === 1 ? "Course" : "Courses"}
                    </span>
                  )}
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-zinc-100 group-hover:text-violet-300 transition-colors">
                    {track.title}
                  </h3>
                  {track.description && (
                    <p className="text-xs text-zinc-400 mt-1 line-clamp-2 leading-relaxed">
                      {track.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs font-medium text-violet-400 group-hover:text-violet-300">
                <span>Explore Track</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
