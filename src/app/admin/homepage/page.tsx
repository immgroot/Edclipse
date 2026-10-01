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
  ArrowUp,
  ArrowDown,
  Users,
  Shield,
  BookOpen,
  X,
  Play,
  Monitor,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import {
  HomepageConfig,
  HeroSlide,
  HomepageSectionItem,
  HomepageSectionAudience,
  DEFAULT_HOMEPAGE_CONFIG,
  DEFAULT_HOMEPAGE_SECTIONS,
} from "@/lib/homepage-config";

export default function AdminHomepageEditorPage() {
  const { success, error } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [config, setConfig] = useState<HomepageConfig>(DEFAULT_HOMEPAGE_CONFIG);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewPersona, setPreviewPersona] = useState<"GUEST" | "STUDENT" | "PRO">("GUEST");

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

  const sections: HomepageSectionItem[] =
    config.sections && config.sections.length > 0
      ? [...config.sections].sort((a, b) => a.order - b.order)
      : DEFAULT_HOMEPAGE_SECTIONS;

  const handleMoveSection = (index: number, direction: "UP" | "DOWN") => {
    const targetIndex = direction === "UP" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= sections.length) return;
    const reordered = [...sections];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);
    const updated = reordered.map((s, idx) => ({ ...s, order: idx }));
    setConfig((prev) => ({ ...prev, sections: updated }));
  };

  const handleUpdateAudience = (id: string, audience: HomepageSectionAudience) => {
    const updated = sections.map((s) => (s.id === id ? { ...s, audience } : s));
    setConfig((prev) => ({ ...prev, sections: updated }));
  };

  const handleToggleSection = (id: string, enabled: boolean) => {
    const updated = sections.map((s) => (s.id === id ? { ...s, enabled } : s));
    setConfig((prev) => {
      const next = { ...prev, sections: updated };
      if (id === "hero") next.showHero = enabled;
      if (id === "explore_skills") next.showExploreSkills = enabled;
      if (id === "membership_banner") next.showMembershipBanner = enabled;
      if (id === "courses") next.showTrendingCourses = enabled;
      return next;
    });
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
            Configure storefront hero slides, section visibility, order, and audience targeting.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setPreviewModalOpen(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-violet-300 bg-violet-950/60 hover:bg-violet-900/60 border border-violet-800/50 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>Audience Simulator</span>
          </button>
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
          {/* 1. Section Order & Audience Targeting */}
          <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-violet-400" />
                  <span>Section Order & Audience Targeting</span>
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Control the sequential rendering order and audience visibility rules for each homepage module.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <label className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-950/60 border border-zinc-800 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.showTopicTabs}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, showTopicTabs: e.target.checked }))
                    }
                    className="w-3.5 h-3.5 rounded text-violet-600 focus:ring-violet-500 border-zinc-700 bg-zinc-900 cursor-pointer"
                  />
                  <span>Topic Filter Tabs</span>
                </label>
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              {sections.map((section, idx) => (
                <div
                  key={section.id}
                  className={`p-4 rounded-xl border transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                    section.enabled
                      ? "bg-zinc-950/70 border-zinc-800/90"
                      : "bg-zinc-950/30 border-zinc-800/40 opacity-60"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {/* Reorder Buttons */}
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveSection(idx, "UP")}
                        className="p-1 rounded-md bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 disabled:hover:bg-zinc-900 text-zinc-300 transition-colors cursor-pointer"
                        title="Move Up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === sections.length - 1}
                        onClick={() => handleMoveSection(idx, "DOWN")}
                        className="p-1 rounded-md bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 disabled:hover:bg-zinc-900 text-zinc-300 transition-colors cursor-pointer"
                        title="Move Down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-[11px] font-mono font-bold text-violet-400">
                        {idx + 1}
                      </span>
                      <div>
                        <span className="text-xs font-semibold text-zinc-100 block">
                          {section.name}
                        </span>
                        <span className="text-[11px] text-zinc-400 block font-mono">
                          ID: {section.id}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 md:gap-4 ml-9 md:ml-0">
                    {/* Audience Selector */}
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] text-zinc-400 uppercase font-mono">
                        Audience:
                      </label>
                      <select
                        value={section.audience}
                        onChange={(e) =>
                          handleUpdateAudience(section.id, e.target.value as HomepageSectionAudience)
                        }
                        className="bg-zinc-900 border border-zinc-700/80 rounded-lg px-2.5 py-1 text-xs text-zinc-200 focus:outline-none focus:border-violet-500"
                      >
                        <option value="ALL">Everyone (Guests & Students)</option>
                        <option value="GUEST_ONLY">Guests Only (Logged Out)</option>
                        <option value="STUDENT_ONLY">Free Students (No Pro)</option>
                        <option value="PRO_ONLY">Pro Members Only (Active Pass)</option>
                      </select>
                    </div>

                    {/* Enable Toggle */}
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={section.enabled}
                        onChange={(e) => handleToggleSection(section.id, e.target.checked)}
                        className="w-4 h-4 rounded text-violet-600 focus:ring-violet-500 border-zinc-700 bg-zinc-900 cursor-pointer"
                      />
                      <span className="text-xs text-zinc-300">
                        {section.enabled ? "Visible" : "Hidden"}
                      </span>
                    </label>
                  </div>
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

      {/* Audience Experience Simulator Modal */}
      {previewModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-zinc-950 border border-zinc-800 rounded-3xl max-w-2xl w-full p-6 sm:p-7 space-y-6 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-4 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-violet-950/60 border border-violet-800/50 text-violet-400">
                  <Monitor className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-zinc-100">
                    Storefront Audience Simulator
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Test homepage section sequence and visibility across visitor personas.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPreviewModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Persona Switcher Tabs */}
            <div className="flex items-center p-1 bg-zinc-900 rounded-2xl border border-zinc-800 shrink-0">
              {[
                { id: "GUEST", label: "Guest (Logged Out)" },
                { id: "STUDENT", label: "Free Student (Logged In)" },
                { id: "PRO", label: "Pro Member (Active Pass)" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPreviewPersona(tab.id as any)}
                  className={`flex-1 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    previewPersona === tab.id
                      ? "bg-violet-600 text-white shadow-md shadow-violet-950/50"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Simulated Stream of Sections */}
            <div className="space-y-3 overflow-y-auto pr-1 flex-1 no-scrollbar">
              <div className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider flex items-center justify-between">
                <span>Rendering Sequence</span>
                <span>Active Persona: {previewPersona}</span>
              </div>

              {sections.map((sec, idx) => {
                let isVisible = sec.enabled;
                let reason = "Visible to everyone";

                if (!sec.enabled) {
                  isVisible = false;
                  reason = "Disabled in settings";
                } else if (sec.audience === "GUEST_ONLY") {
                  isVisible = previewPersona === "GUEST";
                  reason = isVisible
                    ? "Visible: Visitor is an unauthenticated guest"
                    : "Hidden: Target is Guests Only";
                } else if (sec.audience === "STUDENT_ONLY") {
                  isVisible = previewPersona === "STUDENT";
                  reason = isVisible
                    ? "Visible: Visitor is a registered free student"
                    : "Hidden: Target is Free Students Only";
                } else if (sec.audience === "PRO_ONLY") {
                  isVisible = previewPersona === "PRO";
                  reason = isVisible
                    ? "Visible: Visitor has an active Pro membership"
                    : "Hidden: Target is Pro Members Only";
                }

                return (
                  <div
                    key={sec.id}
                    className={`p-4 rounded-2xl border transition-all ${
                      isVisible
                        ? "bg-zinc-900/80 border-emerald-500/40 shadow-sm"
                        : "bg-zinc-950/40 border-zinc-800/50 opacity-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className="w-5 h-5 rounded-md bg-zinc-800 flex items-center justify-center text-[10px] font-mono font-bold text-zinc-300">
                          {idx + 1}
                        </span>
                        <div>
                          <span className="text-xs font-bold text-zinc-100 block">
                            {sec.name}
                          </span>
                          <span className="text-[11px] text-zinc-400 block font-mono">
                            {sec.id} • Rule: {sec.audience}
                          </span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            isVisible
                              ? "bg-emerald-950/60 text-emerald-400 border border-emerald-800/40"
                              : "bg-zinc-900 text-zinc-400 border border-zinc-800"
                          }`}
                        >
                          {isVisible ? "RENDERED" : "SUPPRESSED"}
                        </span>
                        <span className="text-[10px] text-zinc-400 block mt-0.5">
                          {reason}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-zinc-800 pt-4 flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={() => setPreviewModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-300 bg-zinc-900 hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                Close Simulator
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
