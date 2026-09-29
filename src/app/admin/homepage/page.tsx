"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Eye,
  Save,
  Plus,
  Trash2,
  ExternalLink,
  Layers,
  Sparkles,
  Compass,
  CheckCircle2,
  RefreshCw,
  Zap,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { HomepageConfig, HeroSlide, DEFAULT_HOMEPAGE_CONFIG } from "@/lib/homepage-config";

export default function AdminHomepageEditorPage() {
  const { success, error } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [config, setConfig] = useState<HomepageConfig>(DEFAULT_HOMEPAGE_CONFIG);

  useEffect(() => {
    async function loadConfig() {
      try {
        const res = await fetch("/api/admin/homepage");
        if (res.ok) {
          const data = await res.json();
          if (data.config) {
            setConfig(data.config);
          }
        }
      } catch {
        error("Failed to load homepage configuration.");
      } finally {
        setIsLoading(false);
      }
    }
    loadConfig();
  }, []);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await fetch("/api/admin/homepage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });

      if (res.ok) {
        success("Homepage configuration saved successfully!");
      } else {
        const data = await res.json();
        error(data.error || "Failed to save configuration.");
      }
    } catch {
      error("Network error saving homepage configuration.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateSlide = (index: number, field: keyof HeroSlide, value: string) => {
    setConfig((prev) => {
      const nextSlides = [...prev.heroSlides];
      nextSlides[index] = { ...nextSlides[index], [field]: value };
      return { ...prev, heroSlides: nextSlides };
    });
  };

  const handleAddSlide = () => {
    const newSlide: HeroSlide = {
      id: `slide-${Date.now()}`,
      badge: "New Track • Just Released",
      title: "New Featured Curriculum",
      subtitle: "Learn the latest technical concepts with hands-on exercises and real projects.",
      primaryCtaText: "Explore Courses",
      primaryCtaLink: "#courses",
      secondaryCtaText: "Subscribe",
      secondaryCtaLink: "/subscribe",
    };
    setConfig((prev) => ({
      ...prev,
      heroSlides: [...prev.heroSlides, newSlide],
    }));
  };

  const handleDeleteSlide = (index: number) => {
    if (config.heroSlides.length <= 1) {
      error("You must have at least one hero slide.");
      return;
    }
    setConfig((prev) => ({
      ...prev,
      heroSlides: prev.heroSlides.filter((_, idx) => idx !== index),
    }));
  };

  return (
    <div className="space-y-8 pb-12 max-w-5xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-400">
            <Eye className="w-3.5 h-3.5" />
            <span>Storefront Management</span>
          </div>
          <h1 className="text-2xl font-bold text-zinc-100 mt-1">
            Homepage & Discovery Editor
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Configure storefront hero slides, section visibility, and discovery banners.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/"
            target="_blank"
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700 transition-colors flex items-center gap-1.5"
          >
            <span>Live Preview</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer shadow-lg shadow-violet-600/25"
          >
            {isSaving ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>Save Changes</span>
              </>
            )}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <div className="h-40 rounded-2xl bg-zinc-900 animate-pulse" />
          <div className="h-60 rounded-2xl bg-zinc-900 animate-pulse" />
        </div>
      ) : (
        <div className="space-y-8">
          {/* 1. Section Visibility Toggles */}
          <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-4">
            <h2 className="text-base font-bold text-zinc-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-violet-400" />
              <span>Section Visibility Controls</span>
            </h2>
            <p className="text-xs text-zinc-400">
              Toggle storefront modules on or off without code modifications.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
              {[
                {
                  id: "showHero",
                  label: "Hero Carousel",
                  desc: "Top rotating banner with CTAs",
                  value: config.showHero,
                },
                {
                  id: "showExploreSkills",
                  label: "Explore Skills Grid",
                  desc: "5 technical specialization cards",
                  value: config.showExploreSkills,
                },
                {
                  id: "showMembershipBanner",
                  label: "Membership Pass Banner",
                  desc: "All-Access subscription promotion",
                  value: config.showMembershipBanner,
                },
                {
                  id: "showTrendingCourses",
                  label: "Course Grid Section",
                  desc: "Full curriculum listing",
                  value: config.showTrendingCourses,
                },
                {
                  id: "showTopicTabs",
                  label: "Topic Filter Tabs",
                  desc: "Category filters above course grid",
                  value: config.showTopicTabs,
                },
              ].map((toggle) => (
                <div
                  key={toggle.id}
                  className="flex items-center justify-between p-3.5 rounded-xl bg-zinc-950/60 border border-zinc-800/80"
                >
                  <div className="pr-3">
                    <span className="text-xs font-semibold text-zinc-200 block">
                      {toggle.label}
                    </span>
                    <span className="text-[11px] text-zinc-400 block mt-0.5">
                      {toggle.desc}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={toggle.value}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        [toggle.id]: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 rounded text-violet-600 focus:ring-violet-500 border-zinc-700 bg-zinc-900 cursor-pointer"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* 2. Hero Slides Management */}
          <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-violet-400" />
                  <span>Hero Carousel Slides ({config.heroSlides.length})</span>
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Customize the slides displayed in the rotating discovery carousel.
                </p>
              </div>

              <button
                type="button"
                onClick={handleAddSlide}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-violet-300 bg-violet-950/60 hover:bg-violet-900/60 border border-violet-800/50 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Slide</span>
              </button>
            </div>

            <div className="space-y-4 pt-1">
              {config.heroSlides.map((slide, idx) => (
                <div
                  key={slide.id}
                  className="p-5 rounded-2xl bg-zinc-950/80 border border-zinc-800/90 space-y-4"
                >
                  <div className="flex items-center justify-between border-b border-zinc-800/60 pb-3">
                    <span className="text-xs font-mono font-bold text-violet-400">
                      Slide #{idx + 1}
                    </span>
                    {config.heroSlides.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSlide(idx)}
                        className="p-1 rounded-lg text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                        title="Delete slide"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-[11px] font-semibold text-zinc-300 uppercase tracking-wider">
                        Slide Title
                      </label>
                      <input
                        type="text"
                        value={slide.title}
                        onChange={(e) => handleUpdateSlide(idx, "title", e.target.value)}
                        className="w-full bg-zinc-900 border border-zinc-700/80 rounded-xl px-3.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                        placeholder="Master Modern Cybersecurity..."
                      />
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-[11px] font-semibold text-zinc-300 uppercase tracking-wider">
                        Slide Subtitle / Description
                      </label>
                      <textarea
                        rows={2}
                        value={slide.subtitle}
                        onChange={(e) => handleUpdateSlide(idx, "subtitle", e.target.value)}
                        className="w-full bg-zinc-900 border border-zinc-700/80 rounded-xl px-3.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                        placeholder="Comprehensive hands-on labs..."
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-zinc-300 uppercase tracking-wider">
                        Badge Pill (Optional)
                      </label>
                      <input
                        type="text"
                        value={slide.badge || ""}
                        onChange={(e) => handleUpdateSlide(idx, "badge", e.target.value)}
                        className="w-full bg-zinc-900 border border-zinc-700/80 rounded-xl px-3.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                        placeholder="Industry Standard • Practical Labs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-zinc-300 uppercase tracking-wider">
                        Primary CTA Text
                      </label>
                      <input
                        type="text"
                        value={slide.primaryCtaText}
                        onChange={(e) =>
                          handleUpdateSlide(idx, "primaryCtaText", e.target.value)
                        }
                        className="w-full bg-zinc-900 border border-zinc-700/80 rounded-xl px-3.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                        placeholder="Explore Courses"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-zinc-300 uppercase tracking-wider">
                        Primary CTA Link
                      </label>
                      <input
                        type="text"
                        value={slide.primaryCtaLink}
                        onChange={(e) =>
                          handleUpdateSlide(idx, "primaryCtaLink", e.target.value)
                        }
                        className="w-full bg-zinc-900 border border-zinc-700/80 rounded-xl px-3.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                        placeholder="#courses or /courses"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-zinc-300 uppercase tracking-wider">
                        Secondary CTA Text
                      </label>
                      <input
                        type="text"
                        value={slide.secondaryCtaText || ""}
                        onChange={(e) =>
                          handleUpdateSlide(idx, "secondaryCtaText", e.target.value)
                        }
                        className="w-full bg-zinc-900 border border-zinc-700/80 rounded-xl px-3.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                        placeholder="Get All-Access Pass"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
