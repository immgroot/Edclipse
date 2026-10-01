"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  Monitor,
  Tablet,
  Smartphone,
  Eye,
  EyeOff,
  Save,
  Upload,
  RotateCcw,
  Copy,
  Trash2,
  Plus,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  ArrowUp,
  ArrowDown,
  Settings,
  Palette,
  Users,
  Layers,
  Layout,
  Sliders,
  Shield,
  BookOpen,
  Zap,
  Sparkles,
  ExternalLink,
  RefreshCw,
  X,
  FileText,
  Bookmark,
  Compass,
  History,
  Activity,
  FolderPlus,
  HelpCircle,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import {
  HomepageBuilderConfig,
  HomepageSection,
  SectionType,
  CourseCollectionSource,
  CourseLayoutType,
  CourseCardPreset,
  PrimaryAudience,
  ContainerWidth,
  SpacingSize,
  SectionTemplate,
  HomepageVersionRecord,
  DEFAULT_AUDIENCE_CONFIG,
  DEFAULT_DESIGN_CONFIG,
  createDefaultBlock,
  BlockType,
  LayoutPreset,
  HomepageBlock,
} from "@/lib/homepage-builder-types";
import {
  evaluateSectionAudience,
  getAudienceExplanation,
  STANDARD_SIMULATOR_PERSONAS,
  getStandardSimulatorPersonas,
  SimulatorPersona,
} from "@/lib/audience-engine";
import { ValidationResult } from "@/lib/homepage-validator";
import { SectionRenderer } from "@/components/home/builder/SectionRenderer";
import { emitPlatformStateSync } from "@/lib/state-sync";

export default function VisualStorefrontBuilderPage() {
  const { success, error, info } = useToast();

  // Core Builder State
  const [draftConfig, setDraftConfig] = useState<HomepageBuilderConfig | null>(null);
  const [publishedVersion, setPublishedVersion] = useState<number>(1);
  const [lastPublishedAt, setLastPublishedAt] = useState<string | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [activeInspectorTab, setActiveInspectorTab] = useState<
    "content" | "design" | "audience" | "responsive" | "advanced"
  >("content");

  // Device & Preview State
  const [activeDevice, setActiveDevice] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [activePersona, setActivePersona] = useState<SimulatorPersona>(
    STANDARD_SIMULATOR_PERSONAS[0]
  );
  const [showFadedHidden, setShowFadedHidden] = useState<boolean>(true);

  // Modals & Panels
  const [sectionLibraryOpen, setSectionLibraryOpen] = useState(false);
  const [healthCenterOpen, setHealthCenterOpen] = useState(false);
  const [versionHistoryOpen, setVersionHistoryOpen] = useState(false);
  const [saveTemplateModalOpen, setSaveTemplateModalOpen] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [templateCategory, setTemplateCategory] = useState("custom");
  const [publishNoteModalOpen, setPublishNoteModalOpen] = useState(false);
  const [publishNote, setPublishNote] = useState("");

  // Server Data
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [activeTiers, setActiveTiers] = useState<any[]>([]);
  const [coursesList, setCoursesList] = useState<any[]>([]);

  // Compute simulator personas dynamically from configured database tiers
  const availablePersonas = useMemo(() => {
    return getStandardSimulatorPersonas(activeTiers);
  }, [activeTiers]);
  const [versions, setVersions] = useState<HomepageVersionRecord[]>([]);
  const [templates, setTemplates] = useState<SectionTemplate[]>([]);
  const [healthValidation, setHealthValidation] = useState<ValidationResult | null>(null);

  // Visual Column & Block Builder State
  const [activeColumnIndex, setActiveColumnIndex] = useState<number>(0);
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);

  // Load draft & published configs
  const loadBuilderData = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await fetch("/api/admin/homepage");
      if (res.ok) {
        const data = await res.json();
        setDraftConfig(data.draftConfig);
        setPublishedVersion(data.publishedConfig?.builderConfig?.version || 1);
        setLastPublishedAt(data.publishedConfig?.builderConfig?.lastPublishedAt || null);
        setActiveTiers(data.tiers || []);
        setCoursesList(data.courses || []);
        setVersions(data.versions || []);
        setTemplates(data.templates || []);
        setHealthValidation(data.validation || null);

        // Auto-select first section if none selected
        if (!selectedSectionId && data.draftConfig?.sections?.length > 0) {
          setSelectedSectionId(data.draftConfig.sections[0].id);
        }
      } else {
        error("Failed to load storefront builder data.");
      }
    } catch (err) {
      console.error(err);
      error("Network error loading storefront builder.");
    } finally {
      setIsLoading(false);
    }
  }, [error, selectedSectionId]);

  useEffect(() => {
    loadBuilderData();
  }, []);

  // Selected Section Helper
  const selectedSection = useMemo(() => {
    if (!draftConfig?.sections || !selectedSectionId) return null;
    return draftConfig.sections.find((s) => s.id === selectedSectionId) || null;
  }, [draftConfig, selectedSectionId]);

  // Update a section in working draft
  const updateSelectedSection = (updater: (prev: HomepageSection) => HomepageSection) => {
    if (!draftConfig || !selectedSectionId) return;
    setDraftConfig((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sections: prev.sections.map((sec) =>
          sec.id === selectedSectionId ? updater(sec) : sec
        ),
      };
    });
  };

  // Reorder Sections
  const moveSection = (index: number, direction: "up" | "down") => {
    if (!draftConfig) return;
    const sections = [...draftConfig.sections];
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= sections.length) return;

    const temp = sections[index];
    sections[index] = sections[targetIndex];
    sections[targetIndex] = temp;

    // Renumber orders
    const reordered = sections.map((s, idx) => ({ ...s, order: idx }));
    setDraftConfig({ ...draftConfig, sections: reordered });
  };

  // Toggle Section Visibility (enabled/disabled)
  const toggleSectionEnabled = (sectionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!draftConfig) return;
    setDraftConfig({
      ...draftConfig,
      sections: draftConfig.sections.map((s) =>
        s.id === sectionId ? { ...s, enabled: !s.enabled } : s
      ),
    });
  };

  // Duplicate Section
  const duplicateSection = (sectionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!draftConfig) return;
    const target = draftConfig.sections.find((s) => s.id === sectionId);
    if (!target) return;

    const newId = `${target.type.toLowerCase()}-${Date.now().toString(36)}`;
    const cloned: HomepageSection = {
      ...JSON.parse(JSON.stringify(target)),
      id: newId,
      title: `${target.title} (Copy)`,
      order: target.order + 1,
    };

    const targetIdx = draftConfig.sections.findIndex((s) => s.id === sectionId);
    const updated = [...draftConfig.sections];
    updated.splice(targetIdx + 1, 0, cloned);
    const reordered = updated.map((s, idx) => ({ ...s, order: idx }));

    setDraftConfig({ ...draftConfig, sections: reordered });
    setSelectedSectionId(newId);
    success(`Duplicated section as "${cloned.title}"`);
  };

  // Delete Section
  const deleteSection = (sectionId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!draftConfig) return;
    if (draftConfig.sections.length <= 1) {
      error("The storefront must contain at least one section.");
      return;
    }

    const updated = draftConfig.sections
      .filter((s) => s.id !== sectionId)
      .map((s, idx) => ({ ...s, order: idx }));

    setDraftConfig({ ...draftConfig, sections: updated });
    if (selectedSectionId === sectionId) {
      setSelectedSectionId(updated[0]?.id || null);
    }
    success("Section removed from layout.");
  };

  // Add New Section from Library
  const handleAddSection = (type: SectionType, initialData?: Partial<HomepageSection>) => {
    if (!draftConfig) return;
    const id = `${type.toLowerCase().replace(/_/g, "-")}-${Date.now().toString(36)}`;
    const newSection: HomepageSection = {
      id,
      type,
      title: initialData?.title || getDefaultSectionTitle(type),
      subtitle: initialData?.subtitle || "",
      enabled: true,
      order: draftConfig.sections.length,
      audience: DEFAULT_AUDIENCE_CONFIG,
      design: DEFAULT_DESIGN_CONFIG,
      responsive: { hideOnMobile: false, hideOnTablet: false, hideOnDesktop: false },
      emptyHide: false,
      layout: type === "BLANK_SECTION" ? "TWO_COL" : initialData?.layout,
      blocks: type === "BLANK_SECTION" ? [] : initialData?.blocks,
      ...initialData,
    };

    setDraftConfig({
      ...draftConfig,
      sections: [...draftConfig.sections, newSection],
    });
    setSelectedSectionId(id);
    setSectionLibraryOpen(false);
    success(`Added new "${newSection.title}" section`);
  };

  // Helper default title
  function getDefaultSectionTitle(type: SectionType): string {
    switch (type) {
      case "BLANK_SECTION":
        return "Custom Section";
      case "HERO_CAROUSEL":
        return "Master Production-Grade Engineering";
      case "COURSE_COLLECTION":
        return "Featured Curriculums";
      case "SPECIALIZED_TRACKS":
        return "Specialized Career Tracks";
      case "MEMBERSHIP_PROMOTION":
        return "Accelerate Your Skills With Membership";
      case "MEMBERSHIP_COMPARISON":
        return "Choose Your Membership Tier";
      case "CURRENT_MEMBERSHIP_SUMMARY":
        return "Your Active Membership Status";
      case "FEATURE_GRID":
        return "Why Engineers Learn on Edclipse";
      case "RICH_TEXT":
        return "Platform Overview";
      case "CTA_BANNER":
        return "Ready to Accelerate Your Career?";
      case "ANNOUNCEMENT":
        return "Platform Announcement";
      case "IMAGE_BANNER":
        return "Featured Showcase";
      case "DIVIDER_SPACER":
        return "Divider";
      default:
        return "Section";
    }
  }

  // Save Working Draft
  const handleSaveDraft = async () => {
    if (!draftConfig) return;
    setIsSavingDraft(true);
    try {
      const res = await fetch("/api/admin/homepage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SAVE_DRAFT",
          config: draftConfig,
        }),
      });
      if (res.ok) {
        success("Draft saved successfully.");
        // Refresh validation
        const valRes = await fetch("/api/admin/homepage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "VALIDATE", config: draftConfig }),
        });
        if (valRes.ok) {
          const valData = await valRes.json();
          setHealthValidation(valData.validation);
        }
      } else {
        const data = await res.json();
        error(data.error || "Failed to save draft.");
      }
    } catch {
      error("Network error saving draft.");
    } finally {
      setIsSavingDraft(false);
    }
  };

  // Execute Live Publish
  const handleExecutePublish = async () => {
    if (!draftConfig) return;
    setIsPublishing(true);
    try {
      const res = await fetch("/api/admin/homepage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "PUBLISH",
          config: draftConfig,
          changeNote: publishNote || "Published from Visual Storefront Builder",
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setPublishedVersion(data.version);
        setLastPublishedAt(new Date().toISOString());
        setPublishNoteModalOpen(false);
        setPublishNote("");
        success(data.message || `Version ${data.version} successfully published!`);

        // Emit platform state sync so active student browser tabs refresh instantly without reload!
        emitPlatformStateSync("HOMEPAGE_PUBLISHED", { version: data.version });
        loadBuilderData();
      } else {
        if (data.validation) {
          setHealthValidation(data.validation);
          setHealthCenterOpen(true);
        }
        error(data.error || "Cannot publish homepage due to blocking issues.");
      }
    } catch {
      error("Network error executing publish.");
    } finally {
      setIsPublishing(false);
    }
  };

  // Restore Historical Version
  const handleRestoreVersion = async (versionNumber: number) => {
    try {
      const res = await fetch("/api/admin/homepage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RESTORE_VERSION",
          versionNumber,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setDraftConfig(data.draftConfig);
        setVersionHistoryOpen(false);
        success(`Version ${versionNumber} restored to working draft!`);
      } else {
        error("Failed to restore version.");
      }
    } catch {
      error("Network error restoring version.");
    }
  };

  // Save Section as Reusable Template
  const handleSaveAsTemplate = async () => {
    if (!selectedSection || !templateName.trim()) return;
    try {
      const template: SectionTemplate = {
        id: `tpl-${Date.now().toString(36)}`,
        name: templateName.trim(),
        category: templateCategory,
        createdAt: new Date().toISOString(),
        section: JSON.parse(JSON.stringify(selectedSection)),
      };

      const res = await fetch("/api/admin/homepage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SAVE_TEMPLATE",
          template,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setTemplates(data.templates || []);
        setSaveTemplateModalOpen(false);
        setTemplateName("");
        success(`Saved section as template "${template.name}"`);
      } else {
        error("Failed to save template.");
      }
    } catch {
      error("Network error saving template.");
    }
  };

  if (isLoading || !draftConfig) {
    return (
      <div className="min-h-[80vh] flex flex-col items-center justify-center space-y-4">
        <RefreshCw className="w-8 h-8 text-violet-400 animate-spin" />
        <p className="text-zinc-400 font-mono text-sm">Loading Visual Storefront Builder...</p>
      </div>
    );
  }

  // Device canvas wrapper styling
  const canvasWidthClass =
    activeDevice === "desktop"
      ? "w-full max-w-[1536px]"
      : activeDevice === "tablet"
      ? "w-[768px] mx-auto border-x border-zinc-800 shadow-2xl"
      : "w-[375px] mx-auto border-x border-zinc-800 shadow-2xl";

  const errorCount = healthValidation?.errors.length || 0;
  const warningCount = healthValidation?.warnings.length || 0;

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] overflow-hidden bg-zinc-950 text-zinc-100">
      {/* ========================================================================= */}
      {/* BUILDER HEADER / TOP TOOLBAR                                              */}
      {/* ========================================================================= */}
      <header className="h-14 border-b border-zinc-800/80 bg-zinc-900/90 backdrop-blur-md px-4 flex items-center justify-between shrink-0 z-30">
        {/* Left: Branding & Status */}
        <div className="flex items-center gap-3">
          <Link
            href="/admin"
            className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-400 hover:text-violet-300"
          >
            <span>Admin</span>
            <span>/</span>
            <span className="text-zinc-400">Storefront Builder</span>
          </Link>
          <span className="h-4 w-px bg-zinc-800" />
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-violet-950/60 border border-violet-800/60 text-violet-300 text-xs font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>v{publishedVersion} Live</span>
          </div>
          {lastPublishedAt && (
            <span className="text-[11px] text-zinc-400 hidden xl:inline">
              Published: {new Date(lastPublishedAt).toLocaleDateString()}
            </span>
          )}
        </div>

        {/* Center: Device Switcher */}
        <div className="flex items-center bg-zinc-950/80 border border-zinc-800 rounded-lg p-0.5">
          <button
            onClick={() => setActiveDevice("desktop")}
            className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition ${
              activeDevice === "desktop"
                ? "bg-violet-600 text-white shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
            title="Desktop Canvas (100%)"
          >
            <Monitor className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Desktop</span>
          </button>
          <button
            onClick={() => setActiveDevice("tablet")}
            className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition ${
              activeDevice === "tablet"
                ? "bg-violet-600 text-white shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
            title="Tablet Canvas (768px)"
          >
            <Tablet className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Tablet</span>
          </button>
          <button
            onClick={() => setActiveDevice("mobile")}
            className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition ${
              activeDevice === "mobile"
                ? "bg-violet-600 text-white shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
            title="Mobile Canvas (375px)"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Mobile</span>
          </button>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2">
          {/* Health Diagnostics Button */}
          <button
            onClick={() => setHealthCenterOpen(true)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono font-medium transition ${
              errorCount > 0
                ? "bg-rose-950/40 border-rose-800 text-rose-300 hover:bg-rose-900/50"
                : warningCount > 0
                ? "bg-amber-950/40 border-amber-800 text-amber-300 hover:bg-amber-900/50"
                : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
            }`}
            title="Storefront Health Center"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Health</span>
            {errorCount > 0 ? (
              <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px]">
                {errorCount}
              </span>
            ) : warningCount > 0 ? (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-600 text-white text-[10px]">
                {warningCount}
              </span>
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            )}
          </button>

          {/* Version History Button */}
          <button
            onClick={() => setVersionHistoryOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200 text-xs font-mono transition"
            title="Version History"
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden md:inline">History</span>
          </button>

          {/* View Live Storefront */}
          <Link
            href="/"
            target="_blank"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200 text-xs font-mono transition"
            title="Open Live Homepage"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Live</span>
          </Link>

          {/* Save Draft Button */}
          <button
            onClick={handleSaveDraft}
            disabled={isSavingDraft}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium transition disabled:opacity-50"
          >
            {isSavingDraft ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5 text-violet-400" />
            )}
            <span>Save Draft</span>
          </button>

          {/* Publish Button */}
          <button
            onClick={() => setPublishNoteModalOpen(true)}
            disabled={isPublishing || errorCount > 0}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-medium text-xs shadow-md shadow-violet-950/40 transition disabled:opacity-50"
            title={errorCount > 0 ? "Fix blocking health errors before publishing" : "Publish draft to live"}
          >
            {isPublishing ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            <span>Publish to Live</span>
          </button>
        </div>
      </header>

      {/* ========================================================================= */}
      {/* 3-PANEL BUILDER WORKSPACE                                                  */}
      {/* ========================================================================= */}
      <div className="flex-1 flex overflow-hidden">
        {/* ======================================================================= */}
        {/* PANEL 1: LEFT NAVIGATOR / SECTION TREE                                  */}
        {/* ======================================================================= */}
        <aside className="w-72 border-r border-zinc-800 bg-zinc-950/90 flex flex-col shrink-0">
          <div className="p-3 border-b border-zinc-800 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
              <Layers className="w-4 h-4 text-violet-400" />
              <span>Page Structure</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
                {draftConfig.sections.length}
              </span>
            </div>
            <button
              onClick={() => setSectionLibraryOpen(true)}
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium transition"
              title="Add New Section"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>

          {/* Section Tree List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {draftConfig.sections.map((section, idx) => {
              const isSelected = section.id === selectedSectionId;
              return (
                <div
                  key={section.id}
                  onClick={() => setSelectedSectionId(section.id)}
                  className={`group flex items-center justify-between p-2 rounded-xl text-xs cursor-pointer border transition-all ${
                    isSelected
                      ? "bg-violet-950/40 border-violet-600 text-white shadow-md shadow-violet-950/20"
                      : "bg-zinc-900/40 border-zinc-800/80 text-zinc-300 hover:bg-zinc-900 hover:border-zinc-700"
                  } ${!section.enabled ? "opacity-40" : ""}`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="font-mono text-[10px] text-zinc-400 w-4 text-center">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{section.title || section.type}</p>
                      <p className="text-[10px] font-mono text-zinc-400 truncate">
                        {section.type} • {section.audience?.primaryAudience?.replace(/_/g, " ")}
                      </p>
                    </div>
                  </div>

                  {/* Section Tree Actions */}
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={(e) => toggleSectionEnabled(section.id, e)}
                      className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200"
                      title={section.enabled ? "Disable section" : "Enable section"}
                    >
                      {section.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        moveSection(idx, "up");
                      }}
                      disabled={idx === 0}
                      className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 disabled:opacity-20"
                      title="Move up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        moveSection(idx, "down");
                      }}
                      disabled={idx === draftConfig.sections.length - 1}
                      className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 disabled:opacity-20"
                      title="Move down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={(e) => duplicateSection(section.id, e)}
                      className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200"
                      title="Duplicate section"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={(e) => deleteSection(section.id, e)}
                      className="p-1 rounded hover:bg-rose-950 text-rose-400 hover:text-rose-300"
                      title="Delete section"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Left Panel Footer: Templates Button */}
          <div className="p-3 border-t border-zinc-800 bg-zinc-900/40">
            <button
              onClick={() => setSectionLibraryOpen(true)}
              className="w-full flex items-center justify-center gap-2 py-2 rounded-lg border border-dashed border-zinc-700 hover:border-violet-500 text-zinc-400 hover:text-violet-300 text-xs font-medium transition"
            >
              <FolderPlus className="w-4 h-4" />
              <span>Browse Section Library</span>
            </button>
          </div>
        </aside>

        {/* ======================================================================= */}
        {/* PANEL 2: CENTER LIVE VISUAL CANVAS                                      */}
        {/* ======================================================================= */}
        <main className="flex-1 flex flex-col bg-[#09090b] overflow-hidden">
          {/* Persona Simulator Toolbar */}
          <div className="h-11 border-b border-zinc-800 bg-zinc-950/60 px-4 flex items-center justify-between text-xs shrink-0">
            <div className="flex items-center gap-2">
              <span className="font-mono text-zinc-400 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-violet-400" />
                <span>Audience Simulator:</span>
              </span>
              <select
                value={activePersona?.id || availablePersonas[0]?.id}
                onChange={(e) => {
                  const p = availablePersonas.find((item: any) => item.id === e.target.value);
                  if (p) setActivePersona(p);
                }}
                className="bg-zinc-900 border border-zinc-700 rounded-md px-2.5 py-1 text-xs text-zinc-200 focus:outline-none focus:border-violet-500 font-mono"
              >
                {availablePersonas.map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-4 text-zinc-400">
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                <input
                  type="checkbox"
                  checked={showFadedHidden}
                  onChange={(e) => setShowFadedHidden(e.target.checked)}
                  className="rounded border-zinc-700 text-violet-600 focus:ring-0"
                />
                <span>Show Hidden Sections as Faded</span>
              </label>
              <span className="text-[11px] font-mono text-zinc-400">
                Active View: <span className="text-violet-400 capitalize">{activeDevice}</span>
              </span>
            </div>
          </div>

          {/* Canvas Scroll Area */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 flex justify-center">
            <div className={`transition-all duration-300 ${canvasWidthClass} space-y-6`}>
              {draftConfig.sections.map((section) => {
                const evalResult = evaluateSectionAudience(section.audience, activePersona.context);
                const isAudienceHidden = !evalResult.visible;

                if (isAudienceHidden && !showFadedHidden) {
                  return null;
                }

                return (
                  <div
                    key={section.id}
                    className={`relative ${
                      isAudienceHidden ? "opacity-30 border border-dashed border-amber-600/40 rounded-2xl" : ""
                    }`}
                  >
                    {/* Simulator Audience Diagnostic Flag */}
                    {isAudienceHidden && (
                      <div className="absolute top-2 right-4 z-30 px-2 py-0.5 rounded bg-amber-950/80 border border-amber-800 text-amber-300 text-[10px] font-mono">
                        Hidden for {activePersona.label}: {evalResult.reason}
                      </div>
                    )}

                    <SectionRenderer
                      section={section}
                      user={activePersona.context}
                      courses={coursesList}
                      activeTiers={activeTiers}
                      isEditor={true}
                      isSelected={section.id === selectedSectionId}
                      onSelect={(id) => setSelectedSectionId(id)}
                      activeDevice={activeDevice}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </main>

        {/* ======================================================================= */}
        {/* PANEL 3: RIGHT PROPERTIES & INSPECTOR TABS                              */}
        {/* ======================================================================= */}
        <aside className="w-80 lg:w-96 border-l border-zinc-800 bg-zinc-950/95 flex flex-col shrink-0">
          {selectedSection ? (
            <>
              {/* Inspector Header */}
              <div className="p-3 border-b border-zinc-800 flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-zinc-200 truncate">
                    {selectedSection.title || selectedSection.type}
                  </p>
                  <p className="text-[10px] font-mono text-zinc-400 uppercase">
                    {selectedSection.type}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setSaveTemplateModalOpen(true)}
                    className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-violet-400"
                    title="Save as Reusable Template"
                  >
                    <FolderPlus className="w-4 h-4" />
                  </button>
                  <button
                    onClick={(e) => deleteSection(selectedSection.id, e)}
                    className="p-1 rounded hover:bg-rose-950 text-rose-400 hover:text-rose-300"
                    title="Delete Section"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Inspector Tabs Bar */}
              <div className="flex border-b border-zinc-800 bg-zinc-900/50 text-xs">
                {(["content", "design", "audience", "responsive", "advanced"] as const).map(
                  (tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveInspectorTab(tab)}
                      className={`flex-1 py-2 text-center font-medium capitalize border-b-2 transition ${
                        activeInspectorTab === tab
                          ? "border-violet-500 text-violet-400 bg-violet-950/10"
                          : "border-transparent text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {tab}
                    </button>
                  )
                )}
              </div>

              {/* Inspector Tab Content Area */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
                {/* ------------------------------------------------------------- */}
                {/* TAB 1: CONTENT                                                */}
                {/* ------------------------------------------------------------- */}
                {activeInspectorTab === "content" && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-zinc-400 font-medium mb-1">Section Title</label>
                      <input
                        type="text"
                        value={selectedSection.title || ""}
                        onChange={(e) =>
                          updateSelectedSection((prev) => ({ ...prev, title: e.target.value }))
                        }
                        className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-zinc-100 focus:outline-none focus:border-violet-500"
                      />
                    </div>

                    <div>
                      <label className="block text-zinc-400 font-medium mb-1">
                        Subtitle / Description
                      </label>
                      <textarea
                        rows={2}
                        value={selectedSection.subtitle || ""}
                        onChange={(e) =>
                          updateSelectedSection((prev) => ({ ...prev, subtitle: e.target.value }))
                        }
                        className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-zinc-100 focus:outline-none focus:border-violet-500"
                      />
                    </div>

                    {/* ========================================================= */}
                    {/* VISUAL BUILDER: SECTION -> LAYOUT -> TYPED BLOCKS         */}
                    {/* ========================================================= */}
                    {(selectedSection.type === "BLANK_SECTION" ||
                      selectedSection.type === "CUSTOM_SECTION" ||
                      selectedSection.blocks !== undefined) && (
                      <div className="space-y-4 pt-4 border-t border-zinc-800">
                        <div>
                          <label className="block text-zinc-300 font-semibold mb-1">
                            Column Layout
                          </label>
                          <p className="text-[11px] text-zinc-400 mb-2">
                            Select the responsive column structure for this section.
                          </p>
                          <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                            {[
                              { id: "ONE_COL", label: "1 Column (Full)" },
                              { id: "TWO_COL", label: "2 Col (50 / 50)" },
                              { id: "SPLIT_40_60", label: "2 Col (40 / 60)" },
                              { id: "SPLIT_60_40", label: "2 Col (60 / 40)" },
                              { id: "SPLIT_30_70", label: "2 Col (30 / 70)" },
                              { id: "SPLIT_70_30", label: "2 Col (70 / 30)" },
                              { id: "THREE_COL", label: "3 Columns (Equal)" },
                            ].map((l) => (
                              <button
                                key={l.id}
                                type="button"
                                onClick={() =>
                                  updateSelectedSection((prev) => ({
                                    ...prev,
                                    layout: l.id as LayoutPreset,
                                  }))
                                }
                                className={`px-2.5 py-1.5 rounded-lg border text-left transition ${
                                  (selectedSection.layout || "TWO_COL") === l.id
                                    ? "bg-violet-950/60 border-violet-500 text-violet-300 font-bold"
                                    : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                                }`}
                              >
                                {l.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Column Tabs */}
                        <div className="pt-2">
                          <label className="block text-zinc-300 font-semibold mb-1.5">
                            Column Blocks
                          </label>
                          <div className="flex border-b border-zinc-800 bg-zinc-900/40 rounded-t-lg overflow-hidden text-xs">
                            {Array.from({
                              length:
                                selectedSection.layout === "THREE_COL"
                                  ? 3
                                  : selectedSection.layout === "ONE_COL"
                                  ? 1
                                  : 2,
                            }).map((_, colIdx) => {
                              const colBlocksCount = (selectedSection.blocks || []).filter(
                                (b) => (b.column ?? 0) === colIdx
                              ).length;
                              return (
                                <button
                                  key={colIdx}
                                  type="button"
                                  onClick={() => setActiveColumnIndex(colIdx)}
                                  className={`flex-1 py-1.5 text-center font-medium border-b-2 transition flex items-center justify-center gap-1.5 ${
                                    activeColumnIndex === colIdx
                                      ? "border-violet-500 text-violet-300 bg-violet-950/20"
                                      : "border-transparent text-zinc-400 hover:text-zinc-200"
                                  }`}
                                >
                                  <span>
                                    {selectedSection.layout === "ONE_COL"
                                      ? "Single Column"
                                      : colIdx === 0
                                      ? "Left Column (1)"
                                      : colIdx === 1
                                      ? "Right Column (2)"
                                      : `Column ${colIdx + 1}`}
                                  </span>
                                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-zinc-800 text-zinc-400">
                                    {colBlocksCount}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          {/* Add Block to Active Column */}
                          <div className="p-3 bg-zinc-900/60 border border-t-0 border-zinc-800 rounded-b-lg space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-mono text-zinc-400">
                                Add Typed Block:
                              </span>
                              <select
                                onChange={(e) => {
                                  if (e.target.value) {
                                    const newBlock = createDefaultBlock(
                                      e.target.value as BlockType,
                                      activeColumnIndex,
                                      (selectedSection.blocks || []).length
                                    );
                                    updateSelectedSection((prev) => ({
                                      ...prev,
                                      blocks: [...(prev.blocks || []), newBlock],
                                    }));
                                    setEditingBlockId(newBlock.id);
                                    e.target.value = "";
                                  }
                                }}
                                className="bg-zinc-900 border border-violet-600/60 text-violet-300 text-xs rounded-md px-2 py-1 font-semibold focus:outline-none"
                              >
                                <option value="">+ Add Block to Column...</option>
                                <option value="HEADING">Heading Block</option>
                                <option value="PARAGRAPH">Paragraph Block</option>
                                <option value="BUTTON">Single Button</option>
                                <option value="BUTTON_GROUP">Button Group</option>
                                <option value="COURSE_COLLECTION">Course Collection</option>
                                <option value="IMAGE">Image Block</option>
                                <option value="BADGE">Pill Badge</option>
                                <option value="MEMBERSHIP_CTA">Membership CTA Card</option>
                                <option value="DIVIDER">Divider Line</option>
                                <option value="SPACER">Vertical Spacer</option>
                              </select>
                            </div>

                            {/* Blocks List for Active Column */}
                            {(() => {
                              const activeBlocks = (selectedSection.blocks || [])
                                .filter((b) => (b.column ?? 0) === activeColumnIndex)
                                .sort((a, b) => a.order - b.order);

                              if (activeBlocks.length === 0) {
                                return (
                                  <div className="p-4 text-center border border-dashed border-zinc-800 rounded-lg text-[11px] text-zinc-500">
                                    No blocks in this column yet. Use the dropdown above to add one.
                                  </div>
                                );
                              }

                              return (
                                <div className="space-y-2">
                                  {activeBlocks.map((blk, idx) => (
                                    <div
                                      key={blk.id}
                                      className="p-2.5 rounded-lg border border-zinc-800 bg-zinc-950/80 space-y-2"
                                    >
                                      <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-violet-950 text-violet-300 border border-violet-800">
                                            {blk.type}
                                          </span>
                                          <span className="text-xs text-zinc-200 font-medium truncate">
                                            {blk.type === "HEADING"
                                              ? blk.headingConfig?.text
                                              : blk.type === "BUTTON"
                                              ? blk.buttonConfig?.label
                                              : blk.type === "PARAGRAPH"
                                              ? blk.paragraphConfig?.content?.substring(0, 24) + "..."
                                              : blk.type}
                                          </span>
                                        </div>

                                        <div className="flex items-center gap-1 shrink-0">
                                          <button
                                            type="button"
                                            disabled={idx === 0}
                                            onClick={() => {
                                              const blocks = [...(selectedSection.blocks || [])];
                                              const cBlocks = blocks
                                                .filter((b) => (b.column ?? 0) === activeColumnIndex)
                                                .sort((a, b) => a.order - b.order);
                                              const curIdx = cBlocks.findIndex((b) => b.id === blk.id);
                                              if (curIdx > 0) {
                                                const prev = cBlocks[curIdx - 1];
                                                const temp = blk.order;
                                                blk.order = prev.order;
                                                prev.order = temp;
                                                updateSelectedSection((p) => ({ ...p, blocks }));
                                              }
                                            }}
                                            className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 disabled:opacity-30"
                                            title="Move Up"
                                          >
                                            <ArrowUp className="w-3.5 h-3.5" />
                                          </button>

                                          <button
                                            type="button"
                                            disabled={idx === activeBlocks.length - 1}
                                            onClick={() => {
                                              const blocks = [...(selectedSection.blocks || [])];
                                              const cBlocks = blocks
                                                .filter((b) => (b.column ?? 0) === activeColumnIndex)
                                                .sort((a, b) => a.order - b.order);
                                              const curIdx = cBlocks.findIndex((b) => b.id === blk.id);
                                              if (curIdx < cBlocks.length - 1) {
                                                const next = cBlocks[curIdx + 1];
                                                const temp = blk.order;
                                                blk.order = next.order;
                                                next.order = temp;
                                                updateSelectedSection((p) => ({ ...p, blocks }));
                                              }
                                            }}
                                            className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 disabled:opacity-30"
                                            title="Move Down"
                                          >
                                            <ArrowDown className="w-3.5 h-3.5" />
                                          </button>

                                          {/* Move Column Button */}
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const maxCols =
                                                selectedSection.layout === "THREE_COL"
                                                  ? 3
                                                  : selectedSection.layout === "ONE_COL"
                                                  ? 1
                                                  : 2;
                                              const nextCol = ((blk.column ?? 0) + 1) % maxCols;
                                              updateSelectedSection((prev) => ({
                                                ...prev,
                                                blocks: (prev.blocks || []).map((b) =>
                                                  b.id === blk.id ? { ...b, column: nextCol } : b
                                                ),
                                              }));
                                              setActiveColumnIndex(nextCol);
                                            }}
                                            className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200"
                                            title="Move to next column"
                                          >
                                            <Layout className="w-3.5 h-3.5 text-indigo-400" />
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() =>
                                              setEditingBlockId(
                                                editingBlockId === blk.id ? null : blk.id
                                              )
                                            }
                                            className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200"
                                            title="Configure Block"
                                          >
                                            <Sliders className="w-3.5 h-3.5 text-violet-400" />
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() => {
                                              updateSelectedSection((prev) => ({
                                                ...prev,
                                                blocks: (prev.blocks || []).filter(
                                                  (b) => b.id !== blk.id
                                                ),
                                              }));
                                              if (editingBlockId === blk.id) setEditingBlockId(null);
                                            }}
                                            className="p-1 rounded hover:bg-rose-950 text-rose-400 hover:text-rose-300"
                                            title="Delete Block"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </div>

                                      {/* Block Inline Settings Form */}
                                      {editingBlockId === blk.id && (
                                        <div className="p-3 rounded bg-zinc-900 border border-zinc-800 space-y-2.5 text-xs">
                                          {blk.type === "HEADING" && (
                                            <>
                                              <div>
                                                <label className="block text-zinc-400 mb-1">
                                                  Heading Text
                                                </label>
                                                <input
                                                  type="text"
                                                  value={blk.headingConfig?.text || ""}
                                                  onChange={(e) => {
                                                    const val = e.target.value;
                                                    updateSelectedSection((prev) => ({
                                                      ...prev,
                                                      blocks: (prev.blocks || []).map((b) =>
                                                        b.id === blk.id
                                                          ? {
                                                              ...b,
                                                              headingConfig: {
                                                                ...(b.headingConfig || {
                                                                  text: "",
                                                                  level: "h2",
                                                                  align: "left",
                                                                }),
                                                                text: val,
                                                              },
                                                            }
                                                          : b
                                                      ),
                                                    }));
                                                  }}
                                                  className="w-full bg-zinc-950 border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100"
                                                />
                                              </div>
                                              <div className="grid grid-cols-2 gap-2">
                                                <div>
                                                  <label className="block text-zinc-400 mb-1">
                                                    Level
                                                  </label>
                                                  <select
                                                    value={blk.headingConfig?.level || "h2"}
                                                    onChange={(e) => {
                                                      const val = e.target.value as any;
                                                      updateSelectedSection((prev) => ({
                                                        ...prev,
                                                        blocks: (prev.blocks || []).map((b) =>
                                                          b.id === blk.id
                                                            ? {
                                                                ...b,
                                                                headingConfig: {
                                                                  ...(b.headingConfig || {
                                                                    text: "Heading",
                                                                    level: "h2",
                                                                  }),
                                                                  level: val,
                                                                },
                                                              }
                                                            : b
                                                        ),
                                                      }));
                                                    }}
                                                    className="w-full bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-zinc-100"
                                                  >
                                                    <option value="h1">H1 (Hero Heading)</option>
                                                    <option value="h2">H2 (Section Heading)</option>
                                                    <option value="h3">H3 (Subheading)</option>
                                                    <option value="h4">H4 (Small)</option>
                                                  </select>
                                                </div>
                                                <div>
                                                  <label className="block text-zinc-400 mb-1">
                                                    Alignment
                                                  </label>
                                                  <select
                                                    value={blk.headingConfig?.align || "left"}
                                                    onChange={(e) => {
                                                      const val = e.target.value as any;
                                                      updateSelectedSection((prev) => ({
                                                        ...prev,
                                                        blocks: (prev.blocks || []).map((b) =>
                                                          b.id === blk.id
                                                            ? {
                                                                ...b,
                                                                headingConfig: {
                                                                  ...(b.headingConfig || {
                                                                    text: "Heading",
                                                                    level: "h2",
                                                                  }),
                                                                  align: val,
                                                                },
                                                              }
                                                            : b
                                                        ),
                                                      }));
                                                    }}
                                                    className="w-full bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-zinc-100"
                                                  >
                                                    <option value="left">Left</option>
                                                    <option value="center">Center</option>
                                                    <option value="right">Right</option>
                                                  </select>
                                                </div>
                                              </div>
                                            </>
                                          )}

                                          {blk.type === "PARAGRAPH" && (
                                            <>
                                              <div>
                                                <label className="block text-zinc-400 mb-1">
                                                  Paragraph Text
                                                </label>
                                                <textarea
                                                  rows={3}
                                                  value={blk.paragraphConfig?.content || ""}
                                                  onChange={(e) => {
                                                    const val = e.target.value;
                                                    updateSelectedSection((prev) => ({
                                                      ...prev,
                                                      blocks: (prev.blocks || []).map((b) =>
                                                        b.id === blk.id
                                                          ? {
                                                              ...b,
                                                              paragraphConfig: {
                                                                ...(b.paragraphConfig || {
                                                                  content: "",
                                                                  size: "base",
                                                                  align: "left",
                                                                }),
                                                                content: val,
                                                              },
                                                            }
                                                          : b
                                                      ),
                                                    }));
                                                  }}
                                                  className="w-full bg-zinc-950 border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100"
                                                />
                                              </div>
                                            </>
                                          )}

                                          {blk.type === "BUTTON" && (
                                            <div className="space-y-2">
                                              <div>
                                                <label className="block text-zinc-400 mb-1">
                                                  Button Label
                                                </label>
                                                <input
                                                  type="text"
                                                  value={blk.buttonConfig?.label || ""}
                                                  onChange={(e) => {
                                                    const val = e.target.value;
                                                    updateSelectedSection((prev) => ({
                                                      ...prev,
                                                      blocks: (prev.blocks || []).map((b) =>
                                                        b.id === blk.id
                                                          ? {
                                                              ...b,
                                                              buttonConfig: {
                                                                ...(b.buttonConfig || {
                                                                  label: "Click",
                                                                  destinationUrl: "#",
                                                                }),
                                                                label: val,
                                                              },
                                                            }
                                                          : b
                                                      ),
                                                    }));
                                                  }}
                                                  className="w-full bg-zinc-950 border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100"
                                                />
                                              </div>
                                              <div>
                                                <label className="block text-zinc-400 mb-1">
                                                  Destination URL
                                                </label>
                                                <input
                                                  type="text"
                                                  value={blk.buttonConfig?.destinationUrl || ""}
                                                  onChange={(e) => {
                                                    const val = e.target.value;
                                                    updateSelectedSection((prev) => ({
                                                      ...prev,
                                                      blocks: (prev.blocks || []).map((b) =>
                                                        b.id === blk.id
                                                          ? {
                                                              ...b,
                                                              buttonConfig: {
                                                                ...(b.buttonConfig || {
                                                                  label: "Click",
                                                                  destinationUrl: "#",
                                                                }),
                                                                destinationUrl: val,
                                                              },
                                                            }
                                                          : b
                                                      ),
                                                    }));
                                                  }}
                                                  className="w-full bg-zinc-950 border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 font-mono"
                                                />
                                              </div>
                                              <div>
                                                <label className="block text-zinc-400 mb-1">
                                                  Style Variant
                                                </label>
                                                <select
                                                  value={blk.buttonConfig?.style || "primary"}
                                                  onChange={(e) => {
                                                    const val = e.target.value as any;
                                                    updateSelectedSection((prev) => ({
                                                      ...prev,
                                                      blocks: (prev.blocks || []).map((b) =>
                                                        b.id === blk.id
                                                          ? {
                                                              ...b,
                                                              buttonConfig: {
                                                                ...(b.buttonConfig || {
                                                                  label: "Click",
                                                                  destinationUrl: "#",
                                                                }),
                                                                style: val,
                                                              },
                                                            }
                                                          : b
                                                      ),
                                                    }));
                                                  }}
                                                  className="w-full bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-zinc-100"
                                                >
                                                  <option value="primary">Primary (Violet Solid)</option>
                                                  <option value="secondary">Secondary (Dark Surface)</option>
                                                  <option value="outline">Outline (Violet Border)</option>
                                                  <option value="ghost">Ghost (Subtle)</option>
                                                </select>
                                              </div>
                                            </div>
                                          )}

                                          {blk.type === "COURSE_COLLECTION" && (
                                            <div className="space-y-2">
                                              <div>
                                                <label className="block text-zinc-400 mb-1">
                                                  Collection Source
                                                </label>
                                                <select
                                                  value={blk.courseCollectionConfig?.source || "ALL_PUBLISHED"}
                                                  onChange={(e) => {
                                                    const val = e.target.value as any;
                                                    updateSelectedSection((prev) => ({
                                                      ...prev,
                                                      blocks: (prev.blocks || []).map((b) =>
                                                        b.id === blk.id
                                                          ? {
                                                              ...b,
                                                              courseCollectionConfig: {
                                                                ...(b.courseCollectionConfig || {
                                                                  source: "ALL_PUBLISHED",
                                                                  layout: "GRID_3_COL",
                                                                }),
                                                                source: val,
                                                              },
                                                            }
                                                          : b
                                                      ),
                                                    }));
                                                  }}
                                                  className="w-full bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-zinc-100"
                                                >
                                                  <option value="ALL_PUBLISHED">All Published Courses</option>
                                                  <option value="FEATURED_CURATED">Featured &amp; Curated</option>
                                                  <option value="TRENDING_POPULAR">Trending &amp; Popular</option>
                                                  <option value="NEW_RELEASES">New Releases</option>
                                                  <option value="ACCESSIBLE_WITH_CURRENT_MEMBERSHIP">Unlocked by Student Membership</option>
                                                  <option value="FREE">Free Courses</option>
                                                  <option value="PAID_COURSES">Paid Masterclasses</option>
                                                </select>
                                              </div>
                                              <div>
                                                <label className="block text-zinc-400 mb-1">
                                                  Layout
                                                </label>
                                                <select
                                                  value={blk.courseCollectionConfig?.layout || "GRID_3_COL"}
                                                  onChange={(e) => {
                                                    const val = e.target.value as any;
                                                    updateSelectedSection((prev) => ({
                                                      ...prev,
                                                      blocks: (prev.blocks || []).map((b) =>
                                                        b.id === blk.id
                                                          ? {
                                                              ...b,
                                                              courseCollectionConfig: {
                                                                ...(b.courseCollectionConfig || {
                                                                  source: "ALL_PUBLISHED",
                                                                  layout: "GRID_3_COL",
                                                                }),
                                                                layout: val,
                                                              },
                                                            }
                                                          : b
                                                      ),
                                                    }));
                                                  }}
                                                  className="w-full bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-zinc-100"
                                                >
                                                  <option value="GRID_3_COL">Grid (3 Columns)</option>
                                                  <option value="GRID_4_COL">Grid (4 Columns)</option>
                                                  <option value="CAROUSEL">Snap Carousel</option>
                                                  <option value="COMPACT_LIST">Compact List</option>
                                                </select>
                                              </div>
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* COURSE COLLECTION SPECIFIC CONTROLS */}
                    {selectedSection.type === "COURSE_COLLECTION" && (
                      <div className="space-y-3 pt-3 border-t border-zinc-800">
                        <p className="font-semibold text-zinc-300">Course Collection Settings</p>
                        <div>
                          <label className="block text-zinc-400 font-medium mb-1">
                            Course Source (11 Sources)
                          </label>
                          <select
                            value={selectedSection.courseCollection?.source || "ALL_PUBLISHED"}
                            onChange={(e) =>
                              updateSelectedSection((prev) => ({
                                ...prev,
                                courseCollection: {
                                  ...(prev.courseCollection || {
                                    source: "ALL_PUBLISHED",
                                    layout: "GRID_4_COL",
                                    cardPreset: "STANDARD",
                                  }),
                                  source: e.target.value as CourseCollectionSource,
                                },
                              }))
                            }
                            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-zinc-100 focus:outline-none focus:border-violet-500"
                          >
                            <option value="ALL_PUBLISHED">All Published Courses</option>
                            <option value="FEATURED_CURATED">Featured &amp; Curated</option>
                            <option value="TRENDING_POPULAR">Trending &amp; Most Popular</option>
                            <option value="NEW_RELEASES">New Releases</option>
                            <option value="CATEGORY_FILTERED">Specific Category</option>
                            <option value="TAG_FILTERED">Filtered by Tag</option>
                            <option value="PINNED_MANUAL">Manually Selected Courses</option>
                            <option value="DISCOUNTED_COURSES">Discounted / On Sale</option>
                            <option value="INCLUDED_IN_ANY_MEMBERSHIP">
                              Included in Any Membership
                            </option>
                            <option value="SPECIFIC_MEMBERSHIP_TIER">
                              Specific Tier Inclusions
                            </option>
                            <option value="USER_ENROLLED">Student Enrolled (Resume)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-zinc-400 font-medium mb-1">Layout Preset</label>
                          <select
                            value={selectedSection.courseCollection?.layout || "GRID_4_COL"}
                            onChange={(e) =>
                              updateSelectedSection((prev) => ({
                                ...prev,
                                courseCollection: {
                                  ...(prev.courseCollection || {
                                    source: "ALL_PUBLISHED",
                                    layout: "GRID_4_COL",
                                    cardPreset: "STANDARD",
                                  }),
                                  layout: e.target.value as CourseLayoutType,
                                },
                              }))
                            }
                            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-zinc-100 focus:outline-none focus:border-violet-500"
                          >
                            <option value="GRID_4_COL">4-Column Responsive Grid</option>
                            <option value="GRID_3_COL">3-Column Large Cards Grid</option>
                            <option value="CAROUSEL_ROW">Horizontal Carousel Row</option>
                            <option value="COMPACT_LIST">Compact Detailed List</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-zinc-400 font-medium mb-1">Card Preset</label>
                          <select
                            value={selectedSection.courseCollection?.cardPreset || "STANDARD"}
                            onChange={(e) =>
                              updateSelectedSection((prev) => ({
                                ...prev,
                                courseCollection: {
                                  ...(prev.courseCollection || {
                                    source: "ALL_PUBLISHED",
                                    layout: "GRID_4_COL",
                                    cardPreset: "STANDARD",
                                  }),
                                  cardPreset: e.target.value as CourseCardPreset,
                                },
                              }))
                            }
                            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-zinc-100 focus:outline-none focus:border-violet-500"
                          >
                            <option value="STANDARD">Standard Catalog Card</option>
                            <option value="COMPACT">Compact Minimalist</option>
                            <option value="EXPANDED">Expanded (Stats &amp; Details)</option>
                            <option value="HERO_CARD">Hero Showcase Card</option>
                            <option value="MINIMAL_ROW">Minimal Clean Row</option>
                          </select>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-2">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedSection.courseCollection?.showCategoryTabs ?? true}
                              onChange={(e) =>
                                updateSelectedSection((prev) => ({
                                  ...prev,
                                  courseCollection: {
                                    ...(prev.courseCollection || {
                                      source: "ALL_PUBLISHED",
                                      layout: "GRID_4_COL",
                                      cardPreset: "STANDARD",
                                    }),
                                    showCategoryTabs: e.target.checked,
                                  },
                                }))
                              }
                              className="rounded border-zinc-700 text-violet-600 focus:ring-0"
                            />
                            <span className="text-zinc-300">Category Tabs</span>
                          </label>

                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedSection.courseCollection?.showSearchFilter ?? true}
                              onChange={(e) =>
                                updateSelectedSection((prev) => ({
                                  ...prev,
                                  courseCollection: {
                                    ...(prev.courseCollection || {
                                      source: "ALL_PUBLISHED",
                                      layout: "GRID_4_COL",
                                      cardPreset: "STANDARD",
                                    }),
                                    showSearchFilter: e.target.checked,
                                  },
                                }))
                              }
                              className="rounded border-zinc-700 text-violet-600 focus:ring-0"
                            />
                            <span className="text-zinc-300">Search Filter</span>
                          </label>
                        </div>
                      </div>
                    )}

                    {/* HERO SECTION SPECIFIC CONTROLS */}
                    {selectedSection.type === "HERO_CAROUSEL" && (
                      <div className="space-y-3 pt-3 border-t border-zinc-800">
                        <div className="flex items-center justify-between">
                          <p className="font-semibold text-zinc-300">Hero Carousel Slides</p>
                          <button
                            onClick={() => {
                              const newSlide = {
                                id: `slide-${Date.now()}`,
                                title: "Master Production-Grade Architecture",
                                subtitle: "Hands-on labs and curriculums for elite engineers",
                                badge: "NEW CURRICULUM",
                                primaryCtaText: "Explore Courses",
                                primaryCtaLink: "/courses",
                              };
                              updateSelectedSection((prev) => ({
                                ...prev,
                                hero: {
                                  slides: [...(prev.hero?.slides || []), newSlide],
                                  layout: prev.hero?.layout || "CAROUSEL",
                                  autoPlayInterval: prev.hero?.autoPlayInterval || 6500,
                                },
                              }));
                            }}
                            className="flex items-center gap-1 text-[11px] text-violet-400 hover:text-violet-300 font-medium"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Add Slide</span>
                          </button>
                        </div>

                        {(selectedSection.hero?.slides || []).map((slide, sIdx) => (
                          <div
                            key={slide.id}
                            className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 space-y-2"
                          >
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-mono text-zinc-400">Slide {sIdx + 1}</span>
                              <button
                                onClick={() => {
                                  updateSelectedSection((prev) => ({
                                    ...prev,
                                    hero: {
                                      ...prev.hero,
                                      slides: (prev.hero?.slides || []).filter(
                                        (_, idx) => idx !== sIdx
                                      ),
                                    },
                                  }));
                                }}
                                className="text-rose-400 hover:text-rose-300"
                              >
                                Remove
                              </button>
                            </div>
                            <input
                              type="text"
                              value={slide.title}
                              placeholder="Slide Title"
                              onChange={(e) => {
                                const slides = [...(selectedSection.hero?.slides || [])];
                                slides[sIdx].title = e.target.value;
                                updateSelectedSection((prev) => ({
                                  ...prev,
                                  hero: { ...prev.hero, slides },
                                }));
                              }}
                              className="w-full bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-zinc-100"
                            />
                            <input
                              type="text"
                              value={slide.subtitle}
                              placeholder="Slide Subtitle"
                              onChange={(e) => {
                                const slides = [...(selectedSection.hero?.slides || [])];
                                slides[sIdx].subtitle = e.target.value;
                                updateSelectedSection((prev) => ({
                                  ...prev,
                                  hero: { ...prev.hero, slides },
                                }));
                              }}
                              className="w-full bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-zinc-100"
                            />
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                value={slide.primaryCtaText}
                                placeholder="CTA Text"
                                onChange={(e) => {
                                  const slides = [...(selectedSection.hero?.slides || [])];
                                  slides[sIdx].primaryCtaText = e.target.value;
                                  updateSelectedSection((prev) => ({
                                    ...prev,
                                    hero: { ...prev.hero, slides },
                                  }));
                                }}
                                className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-zinc-100"
                              />
                              <input
                                type="text"
                                value={slide.primaryCtaLink}
                                placeholder="CTA Link"
                                onChange={(e) => {
                                  const slides = [...(selectedSection.hero?.slides || [])];
                                  slides[sIdx].primaryCtaLink = e.target.value;
                                  updateSelectedSection((prev) => ({
                                    ...prev,
                                    hero: { ...prev.hero, slides },
                                  }));
                                }}
                                className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-zinc-100"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ------------------------------------------------------------- */}
                {/* TAB 2: DESIGN                                                 */}
                {/* ------------------------------------------------------------- */}
                {activeInspectorTab === "design" && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-zinc-400 font-medium mb-1">
                        Container Width
                      </label>
                      <select
                        value={selectedSection.design?.containerWidth || "wide"}
                        onChange={(e) =>
                          updateSelectedSection((prev) => ({
                            ...prev,
                            design: {
                              ...(prev.design || DEFAULT_DESIGN_CONFIG),
                              containerWidth: e.target.value as ContainerWidth,
                            },
                          }))
                        }
                        className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-zinc-100 focus:outline-none focus:border-violet-500"
                      >
                        <option value="narrow">Narrow (max-w-4xl)</option>
                        <option value="standard">Standard (max-w-7xl)</option>
                        <option value="wide">Wide (max-w-[1536px])</option>
                        <option value="full">Full Width</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-zinc-400 font-medium mb-1">Padding Top</label>
                        <select
                          value={selectedSection.design?.paddingTop || "md"}
                          onChange={(e) =>
                            updateSelectedSection((prev) => ({
                              ...prev,
                              design: {
                                ...(prev.design || DEFAULT_DESIGN_CONFIG),
                                paddingTop: e.target.value as SpacingSize,
                              },
                            }))
                          }
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-zinc-100"
                        >
                          <option value="none">None</option>
                          <option value="sm">Small</option>
                          <option value="md">Medium</option>
                          <option value="lg">Large</option>
                          <option value="xl">Extra Large</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-zinc-400 font-medium mb-1">Padding Bottom</label>
                        <select
                          value={selectedSection.design?.paddingBottom || "md"}
                          onChange={(e) =>
                            updateSelectedSection((prev) => ({
                              ...prev,
                              design: {
                                ...(prev.design || DEFAULT_DESIGN_CONFIG),
                                paddingBottom: e.target.value as SpacingSize,
                              },
                            }))
                          }
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-zinc-100"
                        >
                          <option value="none">None</option>
                          <option value="sm">Small</option>
                          <option value="md">Medium</option>
                          <option value="lg">Large</option>
                          <option value="xl">Extra Large</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-zinc-400 font-medium mb-1">
                        Border Radius
                      </label>
                      <select
                        value={selectedSection.design?.borderRadius || "xl"}
                        onChange={(e) =>
                          updateSelectedSection((prev) => ({
                            ...prev,
                            design: {
                              ...(prev.design || DEFAULT_DESIGN_CONFIG),
                              borderRadius: e.target.value as any,
                            },
                          }))
                        }
                        className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-zinc-100"
                      >
                        <option value="none">Square (None)</option>
                        <option value="sm">Small</option>
                        <option value="md">Medium</option>
                        <option value="lg">Large</option>
                        <option value="xl">Rounded 2XL</option>
                        <option value="2xl">Rounded 3XL</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-zinc-400 font-medium mb-1">
                        Background Color
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={selectedSection.design?.backgroundColor || "transparent"}
                          onChange={(e) =>
                            updateSelectedSection((prev) => ({
                              ...prev,
                              design: {
                                ...(prev.design || DEFAULT_DESIGN_CONFIG),
                                backgroundColor: e.target.value,
                              },
                            }))
                          }
                          className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-zinc-100 font-mono"
                          placeholder="e.g. #09090b or transparent"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedSection((prev) => ({
                              ...prev,
                              design: {
                                ...(prev.design || DEFAULT_DESIGN_CONFIG),
                                backgroundColor: "transparent",
                              },
                            }))
                          }
                          className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px]"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* ------------------------------------------------------------- */}
                {/* TAB 3: AUDIENCE (MODERNIZED & RESOLVED)                       */}
                {/* ------------------------------------------------------------- */}
                {activeInspectorTab === "audience" && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-zinc-300 font-semibold mb-1">
                        Target Audience
                      </label>
                      <p className="text-[11px] text-zinc-400 mb-2">
                        Controls which approved active students see this section. (Edclipse is a
                        private platform).
                      </p>

                      <div className="space-y-1.5">
                        {[
                          {
                            value: "ALL_ACTIVE_STUDENTS",
                            label: "All Active Students",
                            desc: "Visible to all approved students on the platform",
                          },
                          {
                            value: "NO_ACTIVE_MEMBERSHIP",
                            label: "No Active Membership (Upsell)",
                            desc: "Targeted to approved students who do not have an active subscription",
                          },
                          {
                            value: "ANY_ACTIVE_MEMBERSHIP",
                            label: "Any Active Membership",
                            desc: "Targeted to students who have an active subscription in any tier",
                          },
                          {
                            value: "SPECIFIC_TIERS",
                            label: "Specific Membership Tier(s)",
                            desc: "Targeted exclusively to active subscribers of selected tier(s)",
                          },
                        ].map((opt) => (
                          <label
                            key={opt.value}
                            className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                              selectedSection.audience?.primaryAudience === opt.value
                                ? "bg-violet-950/40 border-violet-600 text-white"
                                : "bg-zinc-900/50 border-zinc-800 text-zinc-300 hover:bg-zinc-900"
                            }`}
                          >
                            <input
                              type="radio"
                              name="primaryAudience"
                              value={opt.value}
                              checked={selectedSection.audience?.primaryAudience === opt.value}
                              onChange={() =>
                                updateSelectedSection((prev) => ({
                                  ...prev,
                                  audience: {
                                    ...(prev.audience || DEFAULT_AUDIENCE_CONFIG),
                                    primaryAudience: opt.value as PrimaryAudience,
                                  },
                                }))
                              }
                              className="mt-0.5 border-zinc-700 text-violet-600 focus:ring-0"
                            />
                            <div className="min-w-0">
                              <p className="font-medium text-xs">{opt.label}</p>
                              <p className="text-[10px] text-zinc-400 leading-snug">{opt.desc}</p>
                            </div>
                          </label>
                        ))}
                      </div>
                    </div>

                    {/* Specific Tiers Selection */}
                    {selectedSection.audience?.primaryAudience === "SPECIFIC_TIERS" && (
                      <div className="pt-2 border-t border-zinc-800 space-y-2">
                        <label className="block text-zinc-300 font-semibold">
                          Select Allowed Tiers:
                        </label>
                        {activeTiers.map((tier) => {
                          const isChecked = (
                            selectedSection.audience?.specificTierIds || []
                          ).includes(tier.id);
                          return (
                            <label
                              key={tier.id}
                              className="flex items-center gap-2 p-2 rounded-lg bg-zinc-900/60 border border-zinc-800 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  const currentIds =
                                    selectedSection.audience?.specificTierIds || [];
                                  const nextIds = e.target.checked
                                    ? [...currentIds, tier.id]
                                    : currentIds.filter((id) => id !== tier.id);
                                  updateSelectedSection((prev) => ({
                                    ...prev,
                                    audience: {
                                      ...(prev.audience || DEFAULT_AUDIENCE_CONFIG),
                                      specificTierIds: nextIds,
                                    },
                                  }));
                                }}
                                className="rounded border-zinc-700 text-violet-600 focus:ring-0"
                              />
                              <span className="text-zinc-200">{tier.name}</span>
                              <span className="text-[10px] font-mono text-zinc-400 ml-auto">
                                ({tier.slug})
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {/* Plain Language Summary */}
                    <div className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] space-y-1">
                      <span className="font-semibold text-violet-300 flex items-center gap-1">
                        <HelpCircle className="w-3.5 h-3.5" />
                        <span>Audience Logic Explanation:</span>
                      </span>
                      <p className="text-zinc-400">
                        {getAudienceExplanation(
                          selectedSection.audience || DEFAULT_AUDIENCE_CONFIG
                        )}
                      </p>
                    </div>
                  </div>
                )}

                {/* ------------------------------------------------------------- */}
                {/* TAB 4: RESPONSIVE                                             */}
                {/* ------------------------------------------------------------- */}
                {activeInspectorTab === "responsive" && (
                  <div className="space-y-3">
                    <p className="font-semibold text-zinc-300">Device Visibility</p>
                    <p className="text-[11px] text-zinc-400">
                      Hide this section on specific screen sizes without deleting it.
                    </p>

                    <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-zinc-800 bg-zinc-900/60 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedSection.responsive?.hideOnMobile || false}
                        onChange={(e) =>
                          updateSelectedSection((prev) => ({
                            ...prev,
                            responsive: {
                              ...prev.responsive,
                              hideOnMobile: e.target.checked,
                            },
                          }))
                        }
                        className="rounded border-zinc-700 text-violet-600 focus:ring-0"
                      />
                      <Smartphone className="w-4 h-4 text-zinc-400" />
                      <div>
                        <p className="font-medium text-zinc-200">Hide on Mobile</p>
                        <p className="text-[10px] text-zinc-400">&lt; 640px screens</p>
                      </div>
                    </label>

                    <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-zinc-800 bg-zinc-900/60 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedSection.responsive?.hideOnTablet || false}
                        onChange={(e) =>
                          updateSelectedSection((prev) => ({
                            ...prev,
                            responsive: {
                              ...prev.responsive,
                              hideOnTablet: e.target.checked,
                            },
                          }))
                        }
                        className="rounded border-zinc-700 text-violet-600 focus:ring-0"
                      />
                      <Tablet className="w-4 h-4 text-zinc-400" />
                      <div>
                        <p className="font-medium text-zinc-200">Hide on Tablet</p>
                        <p className="text-[10px] text-zinc-400">640px - 1024px screens</p>
                      </div>
                    </label>

                    <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-zinc-800 bg-zinc-900/60 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedSection.responsive?.hideOnDesktop || false}
                        onChange={(e) =>
                          updateSelectedSection((prev) => ({
                            ...prev,
                            responsive: {
                              ...prev.responsive,
                              hideOnDesktop: e.target.checked,
                            },
                          }))
                        }
                        className="rounded border-zinc-700 text-violet-600 focus:ring-0"
                      />
                      <Monitor className="w-4 h-4 text-zinc-400" />
                      <div>
                        <p className="font-medium text-zinc-200">Hide on Desktop</p>
                        <p className="text-[10px] text-zinc-400">&gt; 1024px screens</p>
                      </div>
                    </label>
                  </div>
                )}

                {/* ------------------------------------------------------------- */}
                {/* TAB 5: ADVANCED                                               */}
                {/* ------------------------------------------------------------- */}
                {activeInspectorTab === "advanced" && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-zinc-400 font-medium mb-1">
                        HTML Anchor ID
                      </label>
                      <input
                        type="text"
                        value={selectedSection.id}
                        onChange={(e) =>
                          updateSelectedSection((prev) => ({
                            ...prev,
                            id: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""),
                          }))
                        }
                        className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-zinc-100 font-mono"
                      />
                      <p className="text-[10px] text-zinc-400 mt-1">
                        Used for anchor navigation (e.g. #{selectedSection.id})
                      </p>
                    </div>

                    <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-zinc-800 bg-zinc-900/60 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedSection.emptyHide || false}
                        onChange={(e) =>
                          updateSelectedSection((prev) => ({
                            ...prev,
                            emptyHide: e.target.checked,
                          }))
                        }
                        className="mt-0.5 rounded border-zinc-700 text-violet-600 focus:ring-0"
                      />
                      <div>
                        <p className="font-medium text-zinc-200">Auto-Hide When Empty</p>
                        <p className="text-[10px] text-zinc-400">
                          Automatically hides this section in live storefront if no courses or slides
                          match the query.
                        </p>
                      </div>
                    </label>

                    <div className="pt-2 border-t border-zinc-800">
                      <button
                        onClick={() => setSaveTemplateModalOpen(true)}
                        className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-medium transition"
                      >
                        <FolderPlus className="w-4 h-4 text-violet-400" />
                        <span>Save as Section Template</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-zinc-400">
              <Layers className="w-8 h-8 mb-2 opacity-40" />
              <p className="text-xs">No section selected</p>
              <p className="text-[11px] text-zinc-400 mt-1">
                Click any section on the canvas or navigator tree to edit its properties.
              </p>
            </div>
          )}
        </aside>
      </div>

      {/* ========================================================================= */}
      {/* MODAL 1: SECTION LIBRARY MODAL                                            */}
      {/* ========================================================================= */}
      {sectionLibraryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-3xl bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderPlus className="w-5 h-5 text-violet-400" />
                <h3 className="font-bold text-zinc-100">Section Library</h3>
              </div>
              <button
                onClick={() => setSectionLibraryOpen(false)}
                className="p-1 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Category: Custom & Blank Section */}
              <div>
                <h4 className="text-xs font-mono uppercase tracking-wider text-violet-400 mb-3">
                  Visual Layout Builder (Section &rarr; Layout &rarr; Blocks)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    onClick={() =>
                      handleAddSection("BLANK_SECTION", {
                        title: "Custom Block Section",
                        layout: "TWO_COL",
                        blocks: [],
                      })
                    }
                    className="flex flex-col text-left p-4 rounded-xl border border-violet-500/60 bg-gradient-to-br from-violet-950/40 via-zinc-900 to-zinc-900 hover:border-violet-400 hover:shadow-lg hover:shadow-violet-950/30 transition group col-span-1 sm:col-span-2"
                  >
                    <div className="flex items-center justify-between w-full">
                      <p className="font-bold text-sm text-violet-300 group-hover:text-white transition">
                        Blank Section (Assemble Custom Blocks)
                      </p>
                      <Plus className="w-4 h-4 text-violet-400" />
                    </div>
                    <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                      Build completely customized sections using safe, typed blocks. Choose 1-, 2-, or 3-column layouts, customize column splits (50/50, 40/60, 60/40, 30/70), and add Headings, Paragraphs, Buttons, Course Collections, and Images.
                    </p>
                  </button>
                </div>
              </div>

              {/* Category: Hero & Banners */}
              <div>
                <h4 className="text-xs font-mono uppercase tracking-wider text-zinc-400 mb-3">
                  Hero &amp; Banners
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    onClick={() =>
                      handleAddSection("HERO_CAROUSEL", {
                        title: "Master Production-Grade Engineering",
                        hero: {
                          layout: "CAROUSEL",
                          autoPlayInterval: 6500,
                          slides: [
                            {
                              id: "slide-1",
                              title: "Production Infrastructure & Cloud Architecture",
                              subtitle: "Learn distributed systems, Kubernetes, and scalable design",
                              primaryCtaText: "Explore Courses",
                              primaryCtaLink: "/courses",
                            },
                          ],
                        },
                      })
                    }
                    className="flex flex-col text-left p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900 hover:border-violet-600 transition"
                  >
                    <p className="font-semibold text-sm text-zinc-100">Hero Carousel</p>
                    <p className="text-xs text-zinc-400 mt-1">
                      Showcase headline, responsive slide carousel, and high-conversion CTAs.
                    </p>
                  </button>

                  <button
                    onClick={() =>
                      handleAddSection("CTA_BANNER", {
                        title: "Accelerate Your Engineering Career",
                        subtitle: "Join over 2,000 active students advancing their technical depth.",
                      })
                    }
                    className="flex flex-col text-left p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900 hover:border-violet-600 transition"
                  >
                    <p className="font-semibold text-sm text-zinc-100">Call-To-Action Banner</p>
                    <p className="text-xs text-zinc-400 mt-1">
                      High-impact full-width call-to-action banner with dual action buttons.
                    </p>
                  </button>

                  <button
                    onClick={() =>
                      handleAddSection("ANNOUNCEMENT", {
                        title: "New Red Teaming Curriculum Now Available",
                        subtitle: "Check out our newest hands-on offensive security laboratory.",
                      })
                    }
                    className="flex flex-col text-left p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900 hover:border-violet-600 transition"
                  >
                    <p className="font-semibold text-sm text-zinc-100">Announcement Bar</p>
                    <p className="text-xs text-zinc-400 mt-1">
                      Compact announcement strip with pulse icon and optional dismissible action.
                    </p>
                  </button>

                  <button
                    onClick={() =>
                      handleAddSection("IMAGE_BANNER", {
                        title: "Interactive Production Engineering",
                      })
                    }
                    className="flex flex-col text-left p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900 hover:border-violet-600 transition"
                  >
                    <p className="font-semibold text-sm text-zinc-100">Image Banner</p>
                    <p className="text-xs text-zinc-400 mt-1">
                      Curated image showcase with dark gradient overlay and text framing.
                    </p>
                  </button>
                </div>
              </div>

              {/* Category: Courses & Curriculums */}
              <div>
                <h4 className="text-xs font-mono uppercase tracking-wider text-zinc-400 mb-3">
                  Courses &amp; Curriculums
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    onClick={() =>
                      handleAddSection("COURSE_COLLECTION", {
                        title: "Featured Masterclasses",
                        courseCollection: {
                          source: "FEATURED_CURATED",
                          layout: "GRID_4_COL",
                          cardPreset: "STANDARD",
                          maxItems: 8,
                          showCategoryTabs: true,
                          showSearchFilter: true,
                        },
                      })
                    }
                    className="flex flex-col text-left p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900 hover:border-violet-600 transition"
                  >
                    <p className="font-semibold text-sm text-zinc-100">Course Collection (11 Sources)</p>
                    <p className="text-xs text-zinc-400 mt-1">
                      Dynamic grid or carousel loaded from featured, trending, new, or membership-included.
                    </p>
                  </button>

                  <button
                    onClick={() =>
                      handleAddSection("SPECIALIZED_TRACKS", {
                        title: "Specialized Engineering Career Tracks",
                        subtitle: "Comprehensive end-to-end curriculums structured for mastery.",
                      })
                    }
                    className="flex flex-col text-left p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900 hover:border-violet-600 transition"
                  >
                    <p className="font-semibold text-sm text-zinc-100">Specialized Tracks</p>
                    <p className="text-xs text-zinc-400 mt-1">
                      Curated career tracks with module progressions, lab hours, and milestone badges.
                    </p>
                  </button>
                </div>
              </div>

              {/* Category: Memberships */}
              <div>
                <h4 className="text-xs font-mono uppercase tracking-wider text-zinc-400 mb-3">
                  Memberships &amp; Subscriptions
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    onClick={() =>
                      handleAddSection("MEMBERSHIP_PROMOTION", {
                        title: "Unlock Unlimited Engineering Curriculums",
                        subtitle: "Get instant access to curated masterclasses with our membership plans.",
                        audience: {
                          primaryAudience: "NO_ACTIVE_MEMBERSHIP",
                        },
                      })
                    }
                    className="flex flex-col text-left p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900 hover:border-violet-600 transition"
                  >
                    <p className="font-semibold text-sm text-zinc-100">Membership Promotion (Upsell)</p>
                    <p className="text-xs text-zinc-400 mt-1">
                      Targeted promotion banner intelligently shown to students without active membership.
                    </p>
                  </button>

                  <button
                    onClick={() =>
                      handleAddSection("MEMBERSHIP_COMPARISON", {
                        title: "Choose the Plan That Fits Your Velocity",
                        subtitle: "Transparent tiers with regional currency and allowance benefits.",
                      })
                    }
                    className="flex flex-col text-left p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900 hover:border-violet-600 transition"
                  >
                    <p className="font-semibold text-sm text-zinc-100">Membership Comparison Matrix</p>
                    <p className="text-xs text-zinc-400 mt-1">
                      Side-by-side tier comparison matrix reading live database tiers dynamically.
                    </p>
                  </button>

                  <button
                    onClick={() =>
                      handleAddSection("CURRENT_MEMBERSHIP_SUMMARY", {
                        title: "Your Active Subscription & Allowance",
                        audience: {
                          primaryAudience: "ANY_ACTIVE_MEMBERSHIP",
                        },
                      })
                    }
                    className="flex flex-col text-left p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900 hover:border-violet-600 transition"
                  >
                    <p className="font-semibold text-sm text-zinc-100">Current Membership Summary</p>
                    <p className="text-xs text-zinc-400 mt-1">
                      Personalized status dashboard for active subscribers displaying remaining allowance.
                    </p>
                  </button>
                </div>
              </div>

              {/* Category: Content & Layout */}
              <div>
                <h4 className="text-xs font-mono uppercase tracking-wider text-zinc-400 mb-3">
                  Content &amp; Layout
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    onClick={() =>
                      handleAddSection("FEATURE_GRID", {
                        title: "Why Elite Engineers Choose Edclipse",
                        subtitle: "Enterprise-grade labs, no marketing fluff, production architecture.",
                      })
                    }
                    className="flex flex-col text-left p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900 hover:border-violet-600 transition"
                  >
                    <p className="font-semibold text-sm text-zinc-100">Feature Grid</p>
                    <p className="text-xs text-zinc-400 mt-1">
                      3 or 4 column feature highlights with Lucide icons and dark glass cards.
                    </p>
                  </button>

                  <button
                    onClick={() =>
                      handleAddSection("RICH_TEXT", {
                        title: "Platform Overview",
                        subtitle: "Structured narrative block with formatted typography and highlights.",
                      })
                    }
                    className="flex flex-col text-left p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900 hover:border-violet-600 transition"
                  >
                    <p className="font-semibold text-sm text-zinc-100">Rich Text</p>
                    <p className="text-xs text-zinc-400 mt-1">
                      Clean formatted content block for statements, curriculum FAQs, or descriptions.
                    </p>
                  </button>

                  <button
                    onClick={() =>
                      handleAddSection("DIVIDER_SPACER", {
                        title: "Divider",
                        design: {
                          paddingTop: "sm",
                          paddingBottom: "sm",
                        },
                      })
                    }
                    className="flex flex-col text-left p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900 hover:border-violet-600 transition"
                  >
                    <p className="font-semibold text-sm text-zinc-100">Divider / Spacer</p>
                    <p className="text-xs text-zinc-400 mt-1">
                      Subtle horizontal divider line or customizable vertical spacing.
                    </p>
                  </button>
                </div>
              </div>

              {/* Saved Templates */}
              {templates.length > 0 && (
                <div>
                  <h4 className="text-xs font-mono uppercase tracking-wider text-zinc-400 mb-3">
                    Saved Templates
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {templates.map((tpl) => (
                      <button
                        key={tpl.id}
                        onClick={() => handleAddSection(tpl.section.type, tpl.section)}
                        className="flex flex-col text-left p-3.5 rounded-xl border border-violet-900/50 bg-violet-950/20 hover:bg-violet-950/40 transition"
                      >
                        <p className="font-semibold text-sm text-violet-300">{tpl.name}</p>
                        <p className="text-xs text-zinc-400 mt-1">
                          Type: {tpl.section.type} • Saved {new Date(tpl.createdAt).toLocaleDateString()}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: HEALTH DIAGNOSTICS CENTER                                        */}
      {/* ========================================================================= */}
      {healthCenterOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-5 h-5 text-violet-400" />
                <h3 className="font-bold text-zinc-100">Storefront Health Center</h3>
              </div>
              <button
                onClick={() => setHealthCenterOpen(false)}
                className="p-1 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {errorCount === 0 && warningCount === 0 ? (
                <div className="p-6 text-center border border-emerald-900/40 bg-emerald-950/20 rounded-xl space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                  <p className="font-semibold text-emerald-300 text-sm">Storefront Health is Clean</p>
                  <p className="text-xs text-zinc-400">
                    No broken entity links, empty collections, or dangerous URLs detected. Ready for
                    instant publishing.
                  </p>
                </div>
              ) : (
                <>
                  {/* Blocking Errors */}
                  {healthValidation?.errors.map((err, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl border border-rose-900/60 bg-rose-950/30 flex items-start gap-3"
                    >
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <div className="flex-1 text-xs">
                        <p className="font-semibold text-rose-300">{err.code}</p>
                        <p className="text-zinc-300 mt-0.5">{err.message}</p>
                        {err.sectionId && (
                          <button
                            onClick={() => {
                              setSelectedSectionId(err.sectionId!);
                              setHealthCenterOpen(false);
                            }}
                            className="mt-1 text-[11px] text-violet-400 hover:underline font-mono"
                          >
                            Jump to Section ({err.sectionId})
                          </button>
                        )}
                      </div>
                    </div>
                  ))}

                  {/* Warnings */}
                  {healthValidation?.warnings.map((warn, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl border border-amber-900/60 bg-amber-950/30 flex items-start gap-3"
                    >
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div className="flex-1 text-xs">
                        <p className="font-semibold text-amber-300">{warn.code}</p>
                        <p className="text-zinc-300 mt-0.5">{warn.message}</p>
                        {warn.sectionId && (
                          <button
                            onClick={() => {
                              setSelectedSectionId(warn.sectionId!);
                              setHealthCenterOpen(false);
                            }}
                            className="mt-1 text-[11px] text-violet-400 hover:underline font-mono"
                          >
                            Jump to Section ({warn.sectionId})
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: VERSION HISTORY MODAL                                            */}
      {/* ========================================================================= */}
      {versionHistoryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-violet-400" />
                <h3 className="font-bold text-zinc-100">Version History Snapshots</h3>
              </div>
              <button
                onClick={() => setVersionHistoryOpen(false)}
                className="p-1 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {versions.length === 0 ? (
                <p className="text-center text-zinc-500 text-xs py-8">
                  No historical version snapshots found. Snapshots are created automatically upon
                  every live publish.
                </p>
              ) : (
                versions.map((ver) => (
                  <div
                    key={ver.versionNumber}
                    className="p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/60 flex items-center justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-violet-400 text-xs">
                          Version {ver.versionNumber}
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          {new Date(ver.publishedAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-200 mt-1">{ver.changeNote}</p>
                      <p className="text-[10px] font-mono text-zinc-400 mt-0.5">
                        Author: {ver.publishedBy} • {ver.snapshot?.sections?.length || 0} sections
                      </p>
                    </div>

                    <button
                      onClick={() => handleRestoreVersion(ver.versionNumber)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-violet-400" />
                      <span>Restore to Draft</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: PUBLISH CONFIRMATION & NOTE MODAL                                */}
      {/* ========================================================================= */}
      {publishNoteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Upload className="w-5 h-5 text-violet-400" />
              <h3 className="font-bold text-zinc-100">Publish Storefront to Live</h3>
            </div>
            <p className="text-xs text-zinc-400">
              This will atomically commit all working sections to the live student storefront and
              create a durable version snapshot.
            </p>

            <div>
              <label className="block text-zinc-300 font-medium text-xs mb-1">
                Release / Change Note (Optional)
              </label>
              <textarea
                rows={3}
                value={publishNote}
                onChange={(e) => setPublishNote(e.target.value)}
                placeholder="e.g. Updated spring masterclasses and specialized career tracks..."
                className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setPublishNoteModalOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-zinc-700 text-zinc-300 hover:bg-zinc-900 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                onClick={handleExecutePublish}
                disabled={isPublishing}
                className="px-4 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shadow-lg shadow-violet-950/40 transition disabled:opacity-50"
              >
                {isPublishing ? "Publishing..." : "Confirm & Publish"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 5: SAVE AS REUSABLE TEMPLATE                                        */}
      {/* ========================================================================= */}
      {saveTemplateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <FolderPlus className="w-5 h-5 text-violet-400" />
              <h3 className="font-bold text-zinc-100">Save Section as Template</h3>
            </div>
            <p className="text-xs text-zinc-400">
              Save this configured section into your reusable template library for quick insertion
              into future store fronts.
            </p>

            <div>
              <label className="block text-zinc-300 font-medium text-xs mb-1">
                Template Name
              </label>
              <input
                type="text"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="e.g. Masterclass 4-Column Grid"
                className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setSaveTemplateModalOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-zinc-700 text-zinc-300 hover:bg-zinc-900 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveAsTemplate}
                disabled={!templateName.trim()}
                className="px-4 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition disabled:opacity-50"
              >
                Save Template
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
