"use client";

import React from "react";
import {
  HomepageSection,
  ContainerWidth,
  SpacingSize,
} from "@/lib/homepage-builder-types";
import { HydratedUserAudienceContext } from "@/lib/audience-engine";
import { HeroSection } from "./HeroSection";
import { CourseCollectionSection } from "./CourseCollectionSection";
import { SpecializedTracksSection } from "./SpecializedTracksSection";
import {
  MembershipPromotionSection,
  MembershipComparisonSection,
  CurrentMembershipSummarySection,
} from "./MembershipSections";
import {
  FeatureGridSection,
  RichTextSection,
  CtaBannerSection,
  AnnouncementSection,
  ImageBannerSection,
  DividerSpacerSection,
} from "./ContentSections";
import { BlockRenderer } from "./BlockRenderer";

interface SectionRendererProps {
  section: HomepageSection;
  user?: HydratedUserAudienceContext | any | null;
  courses?: any[];
  activeTiers?: any[];
  isEditor?: boolean;
  isSelected?: boolean;
  onSelect?: (sectionId: string) => void;
  activeDevice?: "desktop" | "tablet" | "mobile";
}

// Spacing token maps for padding
const PADDING_TOP_MAP: Record<SpacingSize, string> = {
  none: "pt-0",
  xs: "pt-2 sm:pt-3",
  sm: "pt-4 sm:pt-6",
  md: "pt-8 sm:pt-10",
  lg: "pt-12 sm:pt-16",
  xl: "pt-16 sm:pt-24",
};

const PADDING_BOTTOM_MAP: Record<SpacingSize, string> = {
  none: "pb-0",
  xs: "pb-2 sm:pb-3",
  sm: "pb-4 sm:pb-6",
  md: "pb-8 sm:pb-10",
  lg: "pb-12 sm:pb-16",
  xl: "pb-16 sm:pb-24",
};

const CONTAINER_WIDTH_MAP: Record<ContainerWidth, string> = {
  narrow: "max-w-4xl mx-auto px-4 sm:px-6",
  standard: "max-w-7xl mx-auto px-4 sm:px-6 lg:px-8",
  wide: "max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10",
  full: "w-full px-4 sm:px-6 lg:px-8",
};

const BORDER_RADIUS_MAP: Record<string, string> = {
  none: "rounded-none",
  sm: "rounded-md",
  md: "rounded-lg",
  lg: "rounded-xl",
  xl: "rounded-2xl",
  "2xl": "rounded-3xl",
  "3xl": "rounded-[2rem]",
};

export function SectionRenderer({
  section,
  user,
  courses = [],
  activeTiers = [],
  isEditor = false,
  isSelected = false,
  onSelect,
  activeDevice = "desktop",
}: SectionRendererProps) {
  // If not in editor and section is disabled, do not render
  if (!isEditor && !section.enabled) {
    return null;
  }

  // Responsive device visibility check
  const hideOnMobile = section.responsive?.hideOnMobile;
  const hideOnTablet = section.responsive?.hideOnTablet;
  const hideOnDesktop = section.responsive?.hideOnDesktop;

  if (!isEditor) {
    // In live mode, apply responsive CSS hiding classes
    // We render container with responsive classes:
    // hidden sm:block, etc.
  }

  const design = section.design || {};
  const containerWidthClass = CONTAINER_WIDTH_MAP[design.containerWidth || "wide"];
  const ptClass = PADDING_TOP_MAP[design.paddingTop || "md"];
  const pbClass = PADDING_BOTTOM_MAP[design.paddingBottom || "md"];
  const radiusClass = design.borderRadius ? BORDER_RADIUS_MAP[design.borderRadius] || "" : "";

  // Dynamic inline background style if custom hex is provided
  const bgStyle: React.CSSProperties = {};
  if (design.backgroundColor && design.backgroundColor !== "transparent") {
    bgStyle.backgroundColor = design.backgroundColor;
  }

  // Border style
  const borderClasses = [];
  if (design.borderStyle && design.borderStyle !== "none") {
    borderClasses.push("border");
    if (design.borderColor) {
      borderClasses.push(design.borderColor);
    } else {
      borderClasses.push("border-zinc-800/80");
    }
  }

  // Responsive hide classes for live mode
  const responsiveClasses = [];
  if (!isEditor) {
    if (hideOnMobile && !hideOnTablet && !hideOnDesktop) {
      responsiveClasses.push("hidden sm:block");
    } else if (hideOnMobile && hideOnTablet && !hideOnDesktop) {
      responsiveClasses.push("hidden lg:block");
    } else if (!hideOnMobile && hideOnTablet && !hideOnDesktop) {
      responsiveClasses.push("block sm:hidden lg:block");
    } else if (!hideOnMobile && !hideOnTablet && hideOnDesktop) {
      responsiveClasses.push("block lg:hidden");
    } else if (!hideOnMobile && hideOnTablet && hideOnDesktop) {
      responsiveClasses.push("block sm:hidden");
    }
  }

  // Render the specific section content by type
  const renderInnerContent = () => {
    // If this is a Blank Section, Custom Section, or has blocks configured
    if (
      section.type === "BLANK_SECTION" ||
      section.type === "CUSTOM_SECTION" ||
      (section.blocks && section.blocks.length > 0)
    ) {
      const blocks = section.blocks || [];
      const layout = section.layout || "ONE_COL";

      if (blocks.length === 0) {
        if (!isEditor) return null;
        return (
          <div className="py-12 px-6 text-center border-2 border-dashed border-zinc-800 rounded-2xl bg-zinc-900/30 space-y-2">
            <p className="font-semibold text-sm text-zinc-300">Blank Section</p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              Select this section and use the Inspector panel on the right to choose a layout and add typed blocks (Headings, Paragraphs, Buttons, Course Collections).
            </p>
          </div>
        );
      }

      // Render columns based on layout
      switch (layout) {
        case "TWO_COL": {
          const col0 = blocks.filter((b: any) => (b.column ?? 0) === 0).sort((a: any, b: any) => a.order - b.order);
          const col1 = blocks.filter((b: any) => (b.column ?? 0) === 1).sort((a: any, b: any) => a.order - b.order);
          return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8 items-start">
              <div className="space-y-4">
                {col0.map((block: any) => (
                  <BlockRenderer key={block.id} block={block} courses={courses} activeTiers={activeTiers} user={user} isEditor={isEditor} />
                ))}
              </div>
              <div className="space-y-4">
                {col1.map((block: any) => (
                  <BlockRenderer key={block.id} block={block} courses={courses} activeTiers={activeTiers} user={user} isEditor={isEditor} />
                ))}
              </div>
            </div>
          );
        }

        case "SPLIT_40_60": {
          const col0 = blocks.filter((b: any) => (b.column ?? 0) === 0).sort((a: any, b: any) => a.order - b.order);
          const col1 = blocks.filter((b: any) => (b.column ?? 0) === 1).sort((a: any, b: any) => a.order - b.order);
          return (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 items-start">
              <div className="md:col-span-5 space-y-4">
                {col0.map((block: any) => (
                  <BlockRenderer key={block.id} block={block} courses={courses} activeTiers={activeTiers} user={user} isEditor={isEditor} />
                ))}
              </div>
              <div className="md:col-span-7 space-y-4">
                {col1.map((block: any) => (
                  <BlockRenderer key={block.id} block={block} courses={courses} activeTiers={activeTiers} user={user} isEditor={isEditor} />
                ))}
              </div>
            </div>
          );
        }

        case "SPLIT_60_40": {
          const col0 = blocks.filter((b: any) => (b.column ?? 0) === 0).sort((a: any, b: any) => a.order - b.order);
          const col1 = blocks.filter((b: any) => (b.column ?? 0) === 1).sort((a: any, b: any) => a.order - b.order);
          return (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 items-start">
              <div className="md:col-span-7 space-y-4">
                {col0.map((block: any) => (
                  <BlockRenderer key={block.id} block={block} courses={courses} activeTiers={activeTiers} user={user} isEditor={isEditor} />
                ))}
              </div>
              <div className="md:col-span-5 space-y-4">
                {col1.map((block: any) => (
                  <BlockRenderer key={block.id} block={block} courses={courses} activeTiers={activeTiers} user={user} isEditor={isEditor} />
                ))}
              </div>
            </div>
          );
        }

        case "SPLIT_30_70": {
          const col0 = blocks.filter((b: any) => (b.column ?? 0) === 0).sort((a: any, b: any) => a.order - b.order);
          const col1 = blocks.filter((b: any) => (b.column ?? 0) === 1).sort((a: any, b: any) => a.order - b.order);
          return (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 items-start">
              <div className="md:col-span-4 space-y-4">
                {col0.map((block: any) => (
                  <BlockRenderer key={block.id} block={block} courses={courses} activeTiers={activeTiers} user={user} isEditor={isEditor} />
                ))}
              </div>
              <div className="md:col-span-8 space-y-4">
                {col1.map((block: any) => (
                  <BlockRenderer key={block.id} block={block} courses={courses} activeTiers={activeTiers} user={user} isEditor={isEditor} />
                ))}
              </div>
            </div>
          );
        }

        case "SPLIT_70_30": {
          const col0 = blocks.filter((b: any) => (b.column ?? 0) === 0).sort((a: any, b: any) => a.order - b.order);
          const col1 = blocks.filter((b: any) => (b.column ?? 0) === 1).sort((a: any, b: any) => a.order - b.order);
          return (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 items-start">
              <div className="md:col-span-8 space-y-4">
                {col0.map((block: any) => (
                  <BlockRenderer key={block.id} block={block} courses={courses} activeTiers={activeTiers} user={user} isEditor={isEditor} />
                ))}
              </div>
              <div className="md:col-span-4 space-y-4">
                {col1.map((block: any) => (
                  <BlockRenderer key={block.id} block={block} courses={courses} activeTiers={activeTiers} user={user} isEditor={isEditor} />
                ))}
              </div>
            </div>
          );
        }

        case "THREE_COL": {
          const col0 = blocks.filter((b: any) => (b.column ?? 0) === 0).sort((a: any, b: any) => a.order - b.order);
          const col1 = blocks.filter((b: any) => (b.column ?? 0) === 1).sort((a: any, b: any) => a.order - b.order);
          const col2 = blocks.filter((b: any) => (b.column ?? 0) === 2).sort((a: any, b: any) => a.order - b.order);
          return (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
              <div className="space-y-4">
                {col0.map((block: any) => (
                  <BlockRenderer key={block.id} block={block} courses={courses} activeTiers={activeTiers} user={user} isEditor={isEditor} />
                ))}
              </div>
              <div className="space-y-4">
                {col1.map((block: any) => (
                  <BlockRenderer key={block.id} block={block} courses={courses} activeTiers={activeTiers} user={user} isEditor={isEditor} />
                ))}
              </div>
              <div className="space-y-4">
                {col2.map((block: any) => (
                  <BlockRenderer key={block.id} block={block} courses={courses} activeTiers={activeTiers} user={user} isEditor={isEditor} />
                ))}
              </div>
            </div>
          );
        }

        case "ONE_COL":
        default: {
          const sorted = [...blocks].sort((a: any, b: any) => a.order - b.order);
          return (
            <div className="space-y-4">
              {sorted.map((block: any) => (
                <BlockRenderer key={block.id} block={block} courses={courses} activeTiers={activeTiers} user={user} isEditor={isEditor} />
              ))}
            </div>
          );
        }
      }
    }

    switch (section.type) {
      case "HERO_CAROUSEL":
        return <HeroSection section={section} user={user} isEditor={isEditor} />;

      case "COURSE_COLLECTION":
        return (
          <CourseCollectionSection
            section={section}
            user={user}
            initialCourses={courses}
            isEditor={isEditor}
          />
        );

      case "SPECIALIZED_TRACKS":
        return <SpecializedTracksSection section={section} isEditor={isEditor} />;

      case "MEMBERSHIP_PROMOTION":
        return <MembershipPromotionSection section={section} user={user} isEditor={isEditor} />;

      case "MEMBERSHIP_COMPARISON":
        return (
          <MembershipComparisonSection
            section={section}
            user={user}
            tiers={activeTiers}
            isEditor={isEditor}
          />
        );

      case "CURRENT_MEMBERSHIP_SUMMARY":
        return <CurrentMembershipSummarySection section={section} user={user} isEditor={isEditor} />;

      case "FEATURE_GRID":
        return <FeatureGridSection section={section} isEditor={isEditor} />;

      case "RICH_TEXT":
        return <RichTextSection section={section} isEditor={isEditor} />;

      case "CTA_BANNER":
        return <CtaBannerSection section={section} isEditor={isEditor} />;

      case "ANNOUNCEMENT":
        return <AnnouncementSection section={section} isEditor={isEditor} />;

      case "IMAGE_BANNER":
        return <ImageBannerSection section={section} isEditor={isEditor} />;

      case "DIVIDER_SPACER":
        return <DividerSpacerSection section={section} isEditor={isEditor} />;

      default:
        return (
          <div className="p-8 text-center border border-dashed border-zinc-800 rounded-2xl bg-zinc-900/40 text-zinc-500 text-sm">
            Unknown section type: {section.type}
          </div>
        );
    }
  };

  // Editor wrapper with selection outline, hover indicator, and section badge
  if (isEditor) {
    const isHiddenForActiveDevice =
      (activeDevice === "mobile" && hideOnMobile) ||
      (activeDevice === "tablet" && hideOnTablet) ||
      (activeDevice === "desktop" && hideOnDesktop);

    return (
      <div
        id={`editor-section-${section.id}`}
        onClick={(e) => {
          e.stopPropagation();
          onSelect?.(section.id);
        }}
        className={`group relative transition-all duration-200 cursor-pointer ${
          isSelected
            ? "ring-2 ring-violet-500 shadow-2xl shadow-violet-950/30 rounded-2xl bg-violet-950/5"
            : "hover:ring-1 hover:ring-zinc-700/80 rounded-2xl"
        } ${!section.enabled ? "opacity-40 grayscale" : ""} ${
          isHiddenForActiveDevice ? "opacity-30 border border-amber-500/40" : ""
        }`}
      >
        {/* Editor overlay badge with Section Title and Type */}
        <div
          className={`absolute top-2 left-4 z-30 flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-mono font-medium backdrop-blur-md transition-opacity ${
            isSelected
              ? "bg-violet-600 text-white shadow-lg shadow-violet-600/30 opacity-100"
              : "bg-zinc-900/90 text-zinc-400 border border-zinc-800 opacity-0 group-hover:opacity-100"
          }`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
          <span>{section.title || section.type}</span>
          <span className="text-[10px] text-zinc-400 uppercase font-sans">({section.type})</span>
          {!section.enabled && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
              Disabled
            </span>
          )}
          {isHiddenForActiveDevice && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/80 text-amber-300 border border-amber-800">
              Hidden on {activeDevice}
            </span>
          )}
        </div>

        {/* Section Container with Design styles */}
        <div
          className={`w-full ${ptClass} ${pbClass} ${radiusClass} ${borderClasses.join(" ")}`}
          style={bgStyle}
        >
          <div className={containerWidthClass}>{renderInnerContent()}</div>
        </div>
      </div>
    );
  }

  // Live Student Mode
  return (
    <section
      id={section.id}
      className={`w-full ${ptClass} ${pbClass} ${radiusClass} ${borderClasses.join(" ")} ${responsiveClasses.join(" ")}`}
      style={bgStyle}
    >
      <div className={containerWidthClass}>{renderInnerContent()}</div>
    </section>
  );
}
