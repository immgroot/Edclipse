"use client";

import React from "react";
import Link from "next/link";
import {
  HomepageBlock,
  CourseCollectionConfig,
} from "@/lib/homepage-builder-types";
import { CourseCollectionSection } from "./CourseCollectionSection";
import { SpecializedTracksSection } from "./SpecializedTracksSection";
import {
  Sparkles,
  ArrowRight,
  ExternalLink,
  Shield,
  Zap,
  CheckCircle,
} from "lucide-react";

interface BlockRendererProps {
  block: HomepageBlock;
  courses?: any[];
  activeTiers?: any[];
  user?: any;
  isEditor?: boolean;
}

/**
 * Safely sanitizes destination URLs to block dangerous protocols like javascript:
 */
function sanitizeUrl(url?: string): string {
  if (!url) return "#";
  const trimmed = url.trim();
  if (trimmed.toLowerCase().startsWith("javascript:") || trimmed.toLowerCase().startsWith("data:")) {
    return "#";
  }
  return trimmed;
}

export function BlockRenderer({
  block,
  courses = [],
  activeTiers = [],
  user,
  isEditor = false,
}: BlockRendererProps) {
  switch (block.type) {
    case "BADGE": {
      const cfg = block.badgeConfig || { text: "Badge", variant: "accent" };
      const variantClasses = {
        subtle: "bg-zinc-800/80 text-zinc-300 border-zinc-700/60",
        outline: "bg-transparent text-violet-400 border-violet-500/40",
        solid: "bg-violet-600 text-white border-violet-500",
        accent: "bg-violet-950/80 text-violet-300 border-violet-700/50 shadow-sm",
      }[cfg.variant || "accent"] || "bg-violet-950/80 text-violet-300 border-violet-700/50";

      return (
        <div className="w-fit">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider border ${variantClasses}`}
          >
            <Sparkles className="w-3 h-3 text-violet-400" />
            <span>{cfg.text}</span>
          </span>
        </div>
      );
    }

    case "HEADING": {
      const cfg = block.headingConfig || { text: "Heading", level: "h2", align: "left" };
      const alignClass = {
        left: "text-left",
        center: "text-center mx-auto",
        right: "text-right ml-auto",
      }[cfg.align || "left"] || "text-left";

      const gradientClass = cfg.gradient
        ? "bg-clip-text text-transparent bg-gradient-to-r from-white via-zinc-200 to-violet-400"
        : "text-zinc-100";

      switch (cfg.level) {
        case "h1":
          return (
            <h1 className={`text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight ${alignClass} ${gradientClass}`}>
              {cfg.text}
            </h1>
          );
        case "h3":
          return (
            <h3 className={`text-xl sm:text-2xl font-bold tracking-tight ${alignClass} ${gradientClass}`}>
              {cfg.text}
            </h3>
          );
        case "h4":
          return (
            <h4 className={`text-lg sm:text-xl font-semibold tracking-tight ${alignClass} ${gradientClass}`}>
              {cfg.text}
            </h4>
          );
        case "h2":
        default:
          return (
            <h2 className={`text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight ${alignClass} ${gradientClass}`}>
              {cfg.text}
            </h2>
          );
      }
    }

    case "PARAGRAPH": {
      const cfg = block.paragraphConfig || { content: "Content paragraph text.", size: "base", align: "left" };
      const alignClass = {
        left: "text-left",
        center: "text-center mx-auto",
        right: "text-right ml-auto",
      }[cfg.align || "left"] || "text-left";

      const sizeClass = {
        sm: "text-xs sm:text-sm",
        base: "text-sm sm:text-base",
        lg: "text-base sm:text-lg",
      }[cfg.size || "base"] || "text-base";

      const colorClass = cfg.muted ? "text-zinc-400" : "text-zinc-300";

      return (
        <p className={`leading-relaxed max-w-3xl ${sizeClass} ${colorClass} ${alignClass}`}>
          {cfg.content}
        </p>
      );
    }

    case "BUTTON": {
      const cfg = block.buttonConfig || { label: "Click Here", destinationUrl: "#", style: "primary" };
      const styleClasses = {
        primary: "bg-violet-600 hover:bg-violet-500 text-white shadow-lg shadow-violet-950/40 border border-violet-500",
        secondary: "bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700",
        outline: "bg-transparent hover:bg-zinc-900 text-violet-300 hover:text-white border border-violet-500/50",
        ghost: "bg-transparent hover:bg-zinc-900/60 text-zinc-300 hover:text-white border border-transparent",
      }[cfg.style || "primary"] || "bg-violet-600 text-white";

      return (
        <div className={cfg.fullWidth ? "w-full" : "w-fit"}>
          <Link
            href={sanitizeUrl(cfg.destinationUrl)}
            className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-all ${styleClasses} ${
              cfg.fullWidth ? "w-full" : ""
            }`}
          >
            <span>{cfg.label}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      );
    }

    case "BUTTON_GROUP": {
      const cfg = block.buttonGroupConfig || { buttons: [], align: "left", stackOnMobile: true };
      const alignClass = {
        left: "justify-start",
        center: "justify-center mx-auto",
        right: "justify-end ml-auto",
      }[cfg.align || "left"] || "justify-start";

      const stackClass = cfg.stackOnMobile ? "flex-col sm:flex-row" : "flex-row";

      return (
        <div className={`flex items-center gap-3 ${alignClass} ${stackClass}`}>
          {(cfg.buttons || []).map((btn, idx) => {
            const styleClasses = {
              primary: "bg-violet-600 hover:bg-violet-500 text-white shadow-lg shadow-violet-950/40 border border-violet-500",
              secondary: "bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700",
              outline: "bg-transparent hover:bg-zinc-900 text-violet-300 hover:text-white border border-violet-500/50",
              ghost: "bg-transparent hover:bg-zinc-900/60 text-zinc-300 hover:text-white border border-transparent",
            }[btn.style || (idx === 0 ? "primary" : "outline")] || "bg-zinc-800 text-zinc-200";

            return (
              <Link
                key={btn.id || idx}
                href={sanitizeUrl(btn.destinationUrl)}
                className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-all ${styleClasses}`}
              >
                <span>{btn.label}</span>
                {idx === 0 && <ArrowRight className="w-4 h-4" />}
              </Link>
            );
          })}
        </div>
      );
    }

    case "IMAGE": {
      const cfg = block.imageConfig || { imageUrl: "" };
      if (!cfg.imageUrl) {
        if (!isEditor) return null;
        return (
          <div className="w-full aspect-video rounded-2xl bg-zinc-900/60 border border-dashed border-zinc-800 flex items-center justify-center text-xs text-zinc-500">
            No image URL configured
          </div>
        );
      }

      const aspectClass = {
        "16:9": "aspect-video",
        "4:3": "aspect-[4/3]",
        "1:1": "aspect-square",
        auto: "aspect-auto",
      }[cfg.aspectRatio || "16:9"] || "aspect-video";

      const roundedClass = {
        none: "rounded-none",
        md: "rounded-md",
        xl: "rounded-xl",
        "2xl": "rounded-2xl",
        full: "rounded-full",
      }[cfg.rounded || "2xl"] || "rounded-2xl";

      const imgEl = (
        <div className={`relative w-full overflow-hidden bg-zinc-950 border border-zinc-800/80 ${aspectClass} ${roundedClass}`}>
          <img
            src={cfg.imageUrl}
            alt={cfg.altText || "Showcase"}
            className="w-full h-full object-cover"
          />
          {cfg.caption && (
            <div className="absolute bottom-0 inset-x-0 p-3 bg-gradient-to-t from-black/80 to-transparent text-xs text-zinc-300">
              {cfg.caption}
            </div>
          )}
        </div>
      );

      if (cfg.destinationUrl && !cfg.destinationUrl.toLowerCase().startsWith("javascript:")) {
        return (
          <Link href={cfg.destinationUrl} className="block group">
            {imgEl}
          </Link>
        );
      }
      return imgEl;
    }

    case "COURSE_COLLECTION": {
      const cfg: CourseCollectionConfig = block.courseCollectionConfig || {
        source: "ALL_PUBLISHED",
        layout: "GRID_3_COL",
        cardPreset: "STANDARD",
        limit: 6,
      };

      const mockSection = {
        id: `block-courses-${block.id}`,
        type: "COURSE_COLLECTION" as const,
        enabled: true,
        order: block.order,
        courseCollection: cfg,
        courseCollectionConfig: cfg,
      };

      return (
        <CourseCollectionSection
          section={mockSection}
          user={user}
          initialCourses={courses}
          isEditor={isEditor}
        />
      );
    }

    case "TRACK_COLLECTION": {
      const mockSection = {
        id: `block-track-${block.id}`,
        type: "SPECIALIZED_TRACKS" as const,
        enabled: true,
        order: block.order,
        tracks: block.trackCollectionConfig,
      };

      return <SpecializedTracksSection section={mockSection} isEditor={isEditor} />;
    }

    case "MEMBERSHIP_CTA": {
      const cfg = block.membershipCtaConfig || {
        heading: "Accelerate Your Skills With Membership",
        buttonText: "Explore Plans",
        buttonUrl: "/subscribe",
      };

      return (
        <div className="p-6 sm:p-8 rounded-2xl bg-gradient-to-br from-violet-950/40 via-zinc-900/60 to-zinc-900/90 border border-violet-800/40 shadow-xl space-y-4">
          {cfg.badge && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-violet-600 text-white">
              <Zap className="w-3 h-3" />
              <span>{cfg.badge}</span>
            </span>
          )}
          <h3 className="text-xl sm:text-2xl font-bold text-zinc-100">{cfg.heading}</h3>
          {cfg.description && <p className="text-xs sm:text-sm text-zinc-400">{cfg.description}</p>}
          <div className="pt-2">
            <Link
              href={sanitizeUrl(cfg.buttonUrl)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold text-xs shadow-md transition-all"
            >
              <span>{cfg.buttonText}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      );
    }

    case "DIVIDER": {
      const cfg = block.dividerConfig || { style: "subtle" };
      const borderClass = {
        subtle: "border-zinc-800/60",
        standard: "border-zinc-700/80",
        accent: "border-violet-500/40",
      }[cfg.style || "subtle"] || "border-zinc-800/60";

      return <hr className={`my-4 border-t ${borderClass}`} />;
    }

    case "SPACER": {
      const cfg = block.spacerConfig || { height: "md" };
      const heightClass = {
        xs: "h-3",
        sm: "h-6",
        md: "h-10",
        lg: "h-16",
        xl: "h-24",
      }[cfg.height || "md"] || "h-10";

      return <div className={heightClass} aria-hidden="true" />;
    }

    default:
      if (isEditor) {
        return (
          <div className="p-3 text-center border border-dashed border-zinc-800 rounded-lg text-xs text-zinc-500">
            Unknown block type: {block.type}
          </div>
        );
      }
      return null;
  }
}
