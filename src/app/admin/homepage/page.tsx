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
  Tag,
  EyeOff,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";
import {
  HomepageConfig,
  HeroSlide,
  HomepageSectionItem,
  HomepageSectionAudience,
  DEFAULT_HOMEPAGE_CONFIG,
  DEFAULT_HOMEPAGE_SECTIONS,
  evaluateAudience,
} from "@/lib/homepage-config";

export default function AdminHomepageEditorPage() {
  const { success, error } = useToast();
  const { hasPermission } = useAdminPermissions();
  const canView = hasPermission("content.homepage.view");
  const canEditHero = hasPermission("content.homepage.hero.edit");
  const canManageRows = hasPermission("content.homepage.rows.manage");
  const canReorderRows = hasPermission("content.homepage.rows.reorder");
  const canPreview = hasPermission("content.homepage.preview");
  const canPublish = hasPermission("content.homepage.publish");
  const canManage = canManageRows || canEditHero || canPublish;
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [config, setConfig] = useState<HomepageConfig>(DEFAULT_HOMEPAGE_CONFIG);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewPersona, setPreviewPersona] = useState<
    "GUEST" | "STUDENT_NO_PASS" | "SUBSCRIBER" | "SPECIFIC_TIER" | "STAFF"
  >("STUDENT_NO_PASS");
  const [previewTierId, setPreviewTierId] = useState("");
  const [tiers, setTiers] = useState<Array<{ id: string; name: string; slug: string }>>([]);

  // Add Module Modal state
  const [addModuleModalOpen, setAddModuleModalOpen] = useState(false);
  const [newModuleName, setNewModuleName] = useState("");
  const [newModuleId, setNewModuleId] = useState("");
  const [newModuleType, setNewModuleType] = useState<
    "HERO" | "COURSE_CAROUSEL" | "CATEGORY_GRID" | "SPECIALIZED_TRACKS" | "MEMBERSHIP_BANNER" | "CUSTOM_COLLECTION"
  >("CUSTOM_COLLECTION");
  const [newModuleAudience, setNewModuleAudience] = useState<HomepageSectionAudience>("EVERYONE");

  useEffect(() => {
    async function loadData() {
      try {
        const [configRes, tiersRes] = await Promise.all([
          fetch("/api/admin/homepage"),
          fetch("/api/membership/tiers").catch(() => null),
        ]);

        let loadedTiers: Array<{ id: string; name: string; slug: string }> = [];
        if (tiersRes && tiersRes.ok) {
          const tiersData = await tiersRes.json();
          if (Array.isArray(tiersData.tiers)) {
            loadedTiers = tiersData.tiers;
            setTiers(loadedTiers);
            if (loadedTiers.length > 0) {
              setPreviewTierId(loadedTiers[0].slug || loadedTiers[0].id);
            }
          }
        }

        if (configRes.ok) {
          const data = await configRes.json();
          if (data.config) {
            setConfig(data.config);
          } else if (data.publishedConfig) {
            setConfig(data.publishedConfig);
          }
        }
      } catch {
        error("Failed to load homepage configuration.");
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, []);

  const handleSave = async () => {
    if (!canManage) {
      error("You lack permission to modify homepage configuration (content.homepage.rows.manage or content.homepage.hero.edit required).");
      return;
    }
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
      const nextSlides = [...(prev.heroSlides || [])];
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
      heroSlides: [...(prev.heroSlides || []), newSlide],
    }));
  };

  const handleDeleteSlide = (index: number) => {
    if (!config.heroSlides || config.heroSlides.length <= 1) {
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

  const handleUpdateTargetTier = (id: string, targetTierId: string) => {
    const updated = sections.map((s) => (s.id === id ? { ...s, targetTierId } : s));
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

  const handleToggleStatus = (id: string) => {
    const updated = sections.map((s) =>
      s.id === id
        ? { ...s, status: (s.status === "DRAFT" ? "PUBLISHED" : "DRAFT") as "DRAFT" | "PUBLISHED" }
        : s
    );
    setConfig((prev) => ({ ...prev, sections: updated }));
  };

  const handleToggleEmptyHide = (id: string, emptyHide: boolean) => {
    const updated = sections.map((s) => (s.id === id ? { ...s, emptyHide } : s));
    setConfig((prev) => ({ ...prev, sections: updated }));
  };

  const handleDeleteSection = (id: string) => {
    const isCore = ["hero", "explore_skills", "membership_banner", "courses"].includes(id);
    if (isCore) {
      error("Core system sections cannot be removed. You can disable them instead.");
      return;
    }
    const updated = sections.filter((s) => s.id !== id).map((s, idx) => ({ ...s, order: idx }));
    setConfig((prev) => ({ ...prev, sections: updated }));
    success("Section removed.");
  };

  const handleCreateModule = () => {
    if (!newModuleName.trim()) {
      error("Module title is required.");
      return;
    }
    const cleanId = (newModuleId.trim() || newModuleName.toLowerCase().replace(/[^a-z0-9]+/g, "_")).replace(/^_+|_+$/g, "");
    if (sections.some((s) => s.id === cleanId)) {
      error("A module with this ID already exists.");
      return;
    }

    const newSec: HomepageSectionItem = {
      id: cleanId,
      name: newModuleName.trim(),
      enabled: true,
      audience: newModuleAudience,
      order: sections.length,
      moduleType: newModuleType,
      status: "PUBLISHED",
      emptyHide: false,
    };

    setConfig((prev) => ({
      ...prev,
      sections: [...(prev.sections || DEFAULT_HOMEPAGE_SECTIONS), newSec],
    }));

    setAddModuleModalOpen(false);
    setNewModuleName("");
    setNewModuleId("");
    setNewModuleType("CUSTOM_COLLECTION");
    setNewModuleAudience("EVERYONE");
    success(`Module "${newSec.name}" added.`);
  };

  // Build dynamic mock user for simulation without hardcoding Core/Elite
  const getSimulatedUser = () => {
    switch (previewPersona) {
      case "GUEST":
        return null;
      case "STUDENT_NO_PASS":
        return { id: "mock-student", role: "STUDENT", hasActiveMembership: false, isPro: false };
      case "SUBSCRIBER":
        return {
          id: "mock-sub",
          role: "STUDENT",
          hasActiveMembership: true,
          isPro: true,
          membershipTierId: previewTierId || (tiers[0]?.slug || tiers[0]?.id || "active_tier"),
          tierId: previewTierId || (tiers[0]?.id || "active_tier"),
          tierSlug: previewTierId || (tiers[0]?.slug || "active_tier"),
        };
      case "SPECIFIC_TIER":
        return {
          id: "mock-tier-user",
          role: "STUDENT",
          hasActiveMembership: true,
          isPro: true,
          membershipTierId: previewTierId,
          tierId: previewTierId,
          tierSlug: previewTierId,
        };
      case "STAFF":
        return { id: "mock-staff", role: "SUPER_ADMIN", isPlatformStaff: true };
    }
  };

  return (
    <div className="space-y-8 pb-12 max-w-5xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b dark:border-[#272732] border-stone-200 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-400">
            <Eye className="w-3.5 h-3.5" />
            <span>Storefront Management</span>
          </div>
          <h1 className="text-2xl font-bold text-stone-900 dark:text-stone-100 mt-1">
            Homepage & Discovery Editor (5.0)
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            Configure storefront hero slides, dynamic audience targeting, section order, and custom modules.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {canPreview && (
            <>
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
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 transition-colors flex items-center gap-1.5"
              >
                <span>Live Preview</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </>
          )}
          {canManage && (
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
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <div className="h-40 rounded-2xl dark:bg-[#12121a] bg-stone-50 animate-pulse" />
          <div className="h-60 rounded-2xl dark:bg-[#12121a] bg-stone-50 animate-pulse" />
        </div>
      ) : (
        <div className="space-y-8">
          {/* 1. Modules List */}
          <div className="p-6 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-violet-400" />
                  <span>Storefront Discovery Modules ({sections.length})</span>
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  Arrange module sequence and customize persona audience visibility.
                </p>
              </div>

              {canManageRows && (
                <button
                  type="button"
                  onClick={() => setAddModuleModalOpen(true)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-emerald-300 bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-800/50 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Module</span>
                </button>
              )}
            </div>

            <div className="space-y-3 pt-1">
              {sections.map((section, idx) => {
                const isCore = ["hero", "explore_skills", "membership_banner", "courses"].includes(
                  section.id
                );

                return (
                  <div
                    key={section.id}
                    className={`p-4 rounded-2xl border transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                      section.enabled
                        ? "dark:bg-[#181824] bg-stone-50/70 dark:border-[#272732] border-stone-200/90"
                        : "dark:bg-[#181824] bg-stone-50/30 dark:border-[#272732] border-stone-200 opacity-60"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      {/* Reorder Buttons */}
                      <div className="flex flex-col gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0 || !canReorderRows}
                          onClick={() => handleMoveSection(idx, "UP")}
                          className="p-1 rounded-md dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] bg-stone-100 disabled:opacity-30 disabled:hover:dark:bg-[#12121a] bg-stone-50 text-stone-700 dark:text-stone-300 transition-colors cursor-pointer disabled:cursor-not-allowed"
                          title={!canReorderRows ? "Row reordering restricted (content.homepage.rows.reorder required)" : "Move Up"}
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sections.length - 1 || !canReorderRows}
                          onClick={() => handleMoveSection(idx, "DOWN")}
                          className="p-1 rounded-md dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] bg-stone-100 disabled:opacity-30 disabled:hover:dark:bg-[#12121a] bg-stone-50 text-stone-700 dark:text-stone-300 transition-colors cursor-pointer disabled:cursor-not-allowed"
                          title={!canReorderRows ? "Row reordering restricted (content.homepage.rows.reorder required)" : "Move Down"}
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <span className="w-6 h-6 rounded-lg dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 flex items-center justify-center text-[11px] font-mono font-bold text-violet-400">
                          {idx + 1}
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-stone-900 dark:text-stone-100 block">
                              {section.name}
                            </span>
                            {section.moduleType && (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400 border dark:border-[#272732] border-stone-300">
                                {section.moduleType}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(section.id)}
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border cursor-pointer transition-colors ${
                                section.status === "DRAFT"
                                  ? "bg-amber-950/60 text-amber-400 border-amber-800/50"
                                  : "bg-emerald-950/60 text-emerald-400 border-emerald-800/50"
                              }`}
                              title="Click to toggle Published / Draft"
                            >
                              {section.status || "PUBLISHED"}
                            </button>
                          </div>
                          <span className="text-[11px] text-stone-500 dark:text-stone-400 block font-mono mt-0.5">
                            ID: {section.id}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 md:gap-4 ml-9 md:ml-0">
                      {/* Audience Selector */}
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <label className="text-[11px] text-stone-500 dark:text-stone-400 uppercase font-mono">
                            Audience:
                          </label>
                          <select
                            value={section.audience}
                            onChange={(e) =>
                              handleUpdateAudience(section.id, e.target.value as HomepageSectionAudience)
                            }
                            className="dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-300 rounded-lg px-2.5 py-1 text-xs text-stone-800 dark:text-stone-200 focus:outline-none focus:border-violet-500"
                          >
                            <optgroup label="Canonical Audiences">
                              <option value="EVERYONE">Everyone / Approved Students</option>
                              <option value="AUTHENTICATED_STUDENTS">All Logged-in Students</option>
                              <option value="NO_ACTIVE_MEMBERSHIP">No Active Membership (Upsell)</option>
                              <option value="ANY_ACTIVE_MEMBERSHIP">Any Active Membership</option>
                              <option value="SPECIFIC_TIER">Specific Membership Tier</option>
                            </optgroup>
                            {["GUESTS_ONLY", "ALL", "STUDENT_ONLY", "PRO_ONLY"].includes(section.audience) && (
                              <optgroup label="Current Legacy Audience (Deprecated)">
                                <option value={section.audience} disabled>
                                  Legacy: {section.audience} (Deprecated)
                                </option>
                              </optgroup>
                            )}
                          </select>
                        </div>
                        {["GUESTS_ONLY", "ALL", "STUDENT_ONLY", "PRO_ONLY"].includes(section.audience) && (
                          <div className="p-1.5 rounded-lg bg-amber-950/40 border border-amber-800/60 text-[10px] text-amber-300 font-medium max-w-xs mt-1">
                            ⚠️ Deprecated Legacy Audience: This section uses legacy audience '{section.audience}'. Select a canonical audience above to update.
                          </div>
                        )}
                        <span className="text-[10px] text-stone-400 dark:text-stone-500 italic max-w-xs">
                          {section.audience === "EVERYONE" || section.audience === "ALL"
                            ? "Show this section to all approved students."
                            : section.audience === "AUTHENTICATED_STUDENTS"
                            ? "Show this section to all signed-in students."
                            : section.audience === "NO_ACTIVE_MEMBERSHIP" || section.audience === "STUDENT_ONLY"
                            ? "Show this section to students who currently have no active paid membership."
                            : section.audience === "ANY_ACTIVE_MEMBERSHIP" || section.audience === "PRO_ONLY"
                            ? "Show this section to students with any currently active membership."
                            : section.audience === "SPECIFIC_TIER"
                            ? "Show this section only to students whose active membership matches the selected tier."
                            : "Fail-closed safety: Disabled and hidden from logged-in students."}
                        </span>
                      </div>

                      {/* Target Tier (if SPECIFIC_TIER) */}
                      {section.audience === "SPECIFIC_TIER" && (
                        <div className="flex items-center gap-1.5">
                          <label className="text-[11px] text-stone-500 dark:text-stone-400 uppercase font-mono">
                            Tier:
                          </label>
                          {tiers.length > 0 ? (
                            <select
                              value={section.targetTierId || ""}
                              onChange={(e) => handleUpdateTargetTier(section.id, e.target.value)}
                              className="dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-300 rounded-lg px-2 py-1 text-xs text-stone-800 dark:text-stone-200 focus:outline-none focus:border-violet-500"
                            >
                              <option value="">Select Tier...</option>
                              {tiers.map((t) => (
                                <option key={t.id} value={t.slug || t.id}>
                                  {t.name} ({t.slug || t.id})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              placeholder="e.g. tier slug"
                              value={section.targetTierId || ""}
                              onChange={(e) => handleUpdateTargetTier(section.id, e.target.value)}
                              className="dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-300 rounded-lg px-2 py-1 text-xs text-stone-800 dark:text-stone-200 w-28 focus:outline-none focus:border-violet-500"
                            />
                          )}
                        </div>
                      )}

                      {/* Empty Auto-Hide */}
                      <label className="flex items-center gap-1.5 cursor-pointer text-xs text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200">
                        <input
                          type="checkbox"
                          checked={section.emptyHide || false}
                          onChange={(e) => handleToggleEmptyHide(section.id, e.target.checked)}
                          className="w-3.5 h-3.5 rounded text-violet-600 focus:ring-violet-500 dark:border-[#272732] border-stone-300 dark:bg-[#12121a] bg-stone-50 cursor-pointer"
                        />
                        <span className="text-[11px]">Auto-Hide Empty</span>
                      </label>

                      {/* Enable Toggle */}
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={section.enabled}
                          onChange={(e) => handleToggleSection(section.id, e.target.checked)}
                          className="w-4 h-4 rounded text-violet-600 focus:ring-violet-500 dark:border-[#272732] border-stone-300 dark:bg-[#12121a] bg-stone-50 cursor-pointer"
                        />
                        <span className="text-xs text-stone-700 dark:text-stone-300">
                          {section.enabled ? "Visible" : "Hidden"}
                        </span>
                      </label>

                      {/* Delete Custom Section */}
                      {!isCore && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSection(section.id)}
                          className="p-1 rounded text-stone-400 dark:text-stone-500 hover:text-rose-400 transition-colors cursor-pointer"
                          title="Delete module"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Hero Slides Management */}
          <div className="p-6 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-violet-400" />
                  <span>Hero Carousel Slides ({(config.heroSlides || []).length})</span>
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  Customize the slides displayed in the rotating discovery carousel.
                </p>
              </div>

              {canEditHero && (
                <button
                  type="button"
                  onClick={handleAddSlide}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-violet-300 bg-violet-950/60 hover:bg-violet-900/60 border border-violet-800/50 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Slide</span>
                </button>
              )}
            </div>

            <div className="space-y-4 pt-1">
              {(config.heroSlides || []).map((slide, idx) => (
                <div
                  key={slide.id}
                  className="p-5 rounded-2xl dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200/90 space-y-4"
                >
                  <div className="flex items-center justify-between border-b dark:border-[#272732] border-stone-200 pb-3">
                    <span className="text-xs font-mono font-bold text-violet-400">
                      Slide #{idx + 1}
                    </span>
                    {(config.heroSlides || []).length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSlide(idx)}
                        className="p-1 rounded-lg text-stone-400 dark:text-stone-500 hover:text-rose-400 transition-colors cursor-pointer"
                        title="Delete slide"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase tracking-wider">
                        Slide Title
                      </label>
                      <input
                        type="text"
                        value={slide.title}
                        onChange={(e) => handleUpdateSlide(idx, "title", e.target.value)}
                        className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-300 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-violet-500"
                        placeholder="Master Modern Cybersecurity..."
                      />
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase tracking-wider">
                        Slide Subtitle / Description
                      </label>
                      <textarea
                        rows={2}
                        value={slide.subtitle}
                        onChange={(e) => handleUpdateSlide(idx, "subtitle", e.target.value)}
                        className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-300 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-violet-500"
                        placeholder="Comprehensive hands-on labs..."
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase tracking-wider">
                        Badge Pill (Optional)
                      </label>
                      <input
                        type="text"
                        value={slide.badge || ""}
                        onChange={(e) => handleUpdateSlide(idx, "badge", e.target.value)}
                        className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-300 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-violet-500"
                        placeholder="Industry Standard • Practical Labs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase tracking-wider">
                        Primary CTA Text
                      </label>
                      <input
                        type="text"
                        value={slide.primaryCtaText}
                        onChange={(e) =>
                          handleUpdateSlide(idx, "primaryCtaText", e.target.value)
                        }
                        className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-300 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-violet-500"
                        placeholder="Explore Courses"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase tracking-wider">
                        Primary CTA Link
                      </label>
                      <input
                        type="text"
                        value={slide.primaryCtaLink}
                        onChange={(e) =>
                          handleUpdateSlide(idx, "primaryCtaLink", e.target.value)
                        }
                        className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-300 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-violet-500"
                        placeholder="#courses or /courses"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase tracking-wider">
                        Secondary CTA Text
                      </label>
                      <input
                        type="text"
                        value={slide.secondaryCtaText || ""}
                        onChange={(e) =>
                          handleUpdateSlide(idx, "secondaryCtaText", e.target.value)
                        }
                        className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-300 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-violet-500"
                        placeholder="Get All-Access Pass"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-stone-700 dark:text-stone-300 uppercase tracking-wider">
                        Secondary CTA Link
                      </label>
                      <input
                        type="text"
                        value={slide.secondaryCtaLink || ""}
                        onChange={(e) =>
                          handleUpdateSlide(idx, "secondaryCtaLink", e.target.value)
                        }
                        className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-300 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-violet-500"
                        placeholder="/subscribe"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Add Module Modal */}
      {addModuleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-3xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b dark:border-[#272732] border-stone-200 pb-3">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <Plus className="w-4 h-4 text-emerald-400" />
                <span>Add Homepage Module</span>
              </h3>
              <button
                type="button"
                onClick={() => setAddModuleModalOpen(false)}
                className="p-1 rounded-lg text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:text-stone-100 hover:dark:bg-[#12121a] bg-stone-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">Module Title</label>
                <input
                  type="text"
                  value={newModuleName}
                  onChange={(e) => setNewModuleName(e.target.value)}
                  placeholder="e.g. Specialized Red Teaming Tracks"
                  className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-violet-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Unique Identifier (slug)
                </label>
                <input
                  type="text"
                  value={newModuleId}
                  onChange={(e) => setNewModuleId(e.target.value)}
                  placeholder="e.g. red_team_tracks"
                  className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-stone-100 font-mono focus:outline-none focus:border-violet-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">Module Type</label>
                  <select
                    value={newModuleType}
                    onChange={(e) => setNewModuleType(e.target.value as any)}
                    className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-800 dark:text-stone-200 focus:outline-none focus:border-violet-500"
                  >
                    <option value="CUSTOM_COLLECTION">Custom Collection</option>
                    <option value="SPECIALIZED_TRACKS">Specialized Tracks</option>
                    <option value="COURSE_CAROUSEL">Course Carousel</option>
                    <option value="CATEGORY_GRID">Category Grid</option>
                    <option value="MEMBERSHIP_BANNER">Membership Banner</option>
                    <option value="HERO">Hero</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">Initial Audience</label>
                  <select
                    value={newModuleAudience}
                    onChange={(e) => setNewModuleAudience(e.target.value as any)}
                    className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-800 dark:text-stone-200 focus:outline-none focus:border-violet-500"
                  >
                    <option value="EVERYONE">Everyone / Approved Students</option>
                    <option value="AUTHENTICATED_STUDENTS">All Logged-in Students</option>
                    <option value="NO_ACTIVE_MEMBERSHIP">No Active Membership (Upsell)</option>
                    <option value="ANY_ACTIVE_MEMBERSHIP">Any Active Membership</option>
                    <option value="SPECIFIC_TIER">Specific Membership Tier</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setAddModuleModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] bg-stone-100 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateModule}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 transition-colors shadow-lg shadow-emerald-600/20"
              >
                Create Module
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Audience Experience Simulator Modal */}
      {previewModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-3xl max-w-2xl w-full p-6 sm:p-7 space-y-6 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b dark:border-[#272732] border-stone-200 pb-4 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-violet-950/60 border border-violet-800/50 text-violet-400">
                  <Monitor className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                    Storefront Audience Simulator (Authoritative)
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Test live rendering decisions across guest, student, subscriber, and staff personas.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPreviewModalOpen(false)}
                className="p-1.5 rounded-lg text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:text-stone-100 hover:dark:bg-[#12121a] bg-stone-50 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Persona Switcher Tabs */}
            <div className="space-y-2 shrink-0">
              <div className="flex items-center p-1 dark:bg-[#12121a] bg-stone-50 rounded-2xl border dark:border-[#272732] border-stone-200 overflow-x-auto">
                {[
                  { id: "STUDENT_NO_PASS", label: "Active Student (No Pass)" },
                  { id: "SUBSCRIBER", label: "Subscriber (Any Tier)" },
                  { id: "SPECIFIC_TIER", label: "Specific Membership Tier" },
                  { id: "STAFF", label: "Platform Staff (Admin)" },
                  { id: "GUEST", label: "Guest (Logged Out)" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPreviewPersona(tab.id as any)}
                    className={`flex-1 min-w-[100px] py-2 px-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap text-center ${
                      previewPersona === tab.id
                        ? "bg-violet-600 text-white shadow-md shadow-violet-950/50"
                        : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {previewPersona === "SPECIFIC_TIER" && (
                <div className="flex items-center gap-2 px-3 py-2 dark:bg-[#12121a] bg-white rounded-xl border dark:border-[#272732] border-stone-200 text-xs">
                  <span className="text-stone-500 dark:text-stone-400">Simulate Member with Tier:</span>
                  {tiers.length > 0 ? (
                    <select
                      value={previewTierId}
                      onChange={(e) => setPreviewTierId(e.target.value)}
                      className="dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-300 px-2 py-1 rounded text-stone-800 dark:text-stone-200 text-xs"
                    >
                      {tiers.map((t) => (
                        <option key={t.id} value={t.slug || t.id}>
                          {t.name} ({t.slug || t.id})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={previewTierId}
                      onChange={(e) => setPreviewTierId(e.target.value)}
                      placeholder="e.g. tier slug"
                      className="dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-300 px-2 py-0.5 rounded text-stone-800 dark:text-stone-200 text-xs w-36 font-mono"
                    />
                  )}
                </div>
              )}
            </div>

            {/* Simulated Stream of Sections */}
            <div className="space-y-3 overflow-y-auto pr-1 flex-1 no-scrollbar">
              <div className="text-[11px] font-mono text-stone-500 dark:text-stone-400 uppercase tracking-wider flex items-center justify-between">
                <span>Rendering Sequence</span>
                <span>Active Persona: {previewPersona}</span>
              </div>

              {sections.map((sec, idx) => {
                const simulatedUser = getSimulatedUser();
                let isAllowed = sec.enabled;
                let reason = "Visible to everyone";

                if (!sec.enabled) {
                  isAllowed = false;
                  reason = "Module is disabled";
                } else if (sec.status === "DRAFT" && previewPersona !== "STAFF") {
                  isAllowed = false;
                  reason = "Suppressed: Module status is DRAFT (visible to staff only)";
                } else {
                  const passedAudience = evaluateAudience(sec.audience, simulatedUser, sec.targetTierId);
                  if (!passedAudience) {
                    isAllowed = false;
                    reason = `Suppressed by audience rule: ${sec.audience}${
                      sec.targetTierId ? ` (Target: ${sec.targetTierId})` : ""
                    }`;
                  } else {
                    isAllowed = true;
                    reason = `Satisfies rule: ${sec.audience}`;
                  }
                }

                return (
                  <div
                    key={sec.id}
                    className={`p-4 rounded-2xl border transition-all ${
                      isAllowed
                        ? "dark:bg-[#12121a] bg-white border-emerald-500/40 shadow-sm"
                        : "dark:bg-[#181824] bg-stone-50/40 dark:border-[#272732] border-stone-200 opacity-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className="w-5 h-5 rounded-md dark:bg-[#181824] bg-stone-100 flex items-center justify-center text-[10px] font-mono font-bold text-stone-700 dark:text-stone-300">
                          {idx + 1}
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-stone-900 dark:text-stone-100 block">
                              {sec.name}
                            </span>
                            {sec.status === "DRAFT" && (
                              <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-amber-950/80 text-amber-400 border border-amber-800/50">
                                DRAFT
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-stone-500 dark:text-stone-400 block font-mono">
                            {sec.id} • Rule: {sec.audience}
                          </span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            isAllowed
                              ? "bg-emerald-950/60 text-emerald-400 border border-emerald-800/40"
                              : "dark:bg-[#12121a] bg-stone-50 text-stone-500 dark:text-stone-400 border dark:border-[#272732] border-stone-200"
                          }`}
                        >
                          {isAllowed ? "RENDERED" : "SUPPRESSED"}
                        </span>
                        <span className="text-[10px] text-stone-500 dark:text-stone-400 block mt-0.5">
                          {reason}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="border-t dark:border-[#272732] border-stone-200 pt-4 flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={() => setPreviewModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-stone-700 dark:text-stone-300 dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] bg-stone-100 transition-colors cursor-pointer"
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
