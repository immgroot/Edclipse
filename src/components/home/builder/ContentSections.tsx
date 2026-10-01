"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Sparkles,
  ArrowRight,
  Shield,
  Cpu,
  Code2,
  Cloud,
  Database,
  Layers,
  CheckCircle2,
  AlertCircle,
  X,
  ExternalLink,
} from "lucide-react";
import {
  FeatureGridConfig,
  RichTextConfig,
  CtaBannerConfig,
  AnnouncementConfig,
  ImageBannerConfig,
  DividerSpacerConfig,
  HomepageSection,
} from "@/lib/homepage-builder-types";

/**
 * Feature Grid Section
 */
export function FeatureGridSection({
  config: propConfig,
  section,
  isEditor = false,
}: {
  config?: FeatureGridConfig;
  section?: any;
  isEditor?: boolean;
}) {
  const config = propConfig || section?.featureGridConfig;
  const features = config?.features || [
    {
      id: "f-1",
      iconName: "Shield",
      title: "Production Security Labs",
      description: "Hands-on browser-based environments simulating modern offensive and defensive scenarios.",
    },
    {
      id: "f-2",
      iconName: "Cpu",
      title: "Enterprise AI Workflows",
      description: "Design multi-agent cognitive systems, fine-tune models, and deploy reliable LLM pipelines.",
    },
    {
      id: "f-3",
      iconName: "Cloud",
      title: "Cloud & Microservices",
      description: "Build distributed architectures with Docker, Kubernetes, Caddy, and robust PostgreSQL schemas.",
    },
  ];

  const getFeatureIcon = (name: string) => {
    switch (name.toLowerCase()) {
      case "shield":
        return <Shield className="w-5 h-5 text-violet-400" />;
      case "cpu":
        return <Cpu className="w-5 h-5 text-indigo-400" />;
      case "code":
        return <Code2 className="w-5 h-5 text-emerald-400" />;
      case "cloud":
        return <Cloud className="w-5 h-5 text-sky-400" />;
      case "database":
        return <Database className="w-5 h-5 text-amber-400" />;
      default:
        return <Layers className="w-5 h-5 text-violet-400" />;
    }
  };

  const colMap: Record<number, string> = {
    2: "grid-cols-1 md:grid-cols-2",
    3: "grid-cols-1 md:grid-cols-3",
    4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
  };
  const colClass = colMap[config?.columns || 3] || colMap[3];

  return (
    <div className={`grid ${colClass} gap-5`}>
      {features.map((feature: any) => (
        <div
          key={feature.id}
          className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800/80 hover:border-violet-500/40 transition-all flex flex-col justify-between space-y-3"
        >
          <div className="space-y-3">
            <div className="p-2.5 w-fit rounded-xl bg-violet-950/60 border border-violet-800/40">
              {getFeatureIcon(feature.iconName)}
            </div>
            <h3 className="text-sm font-semibold text-zinc-100">{feature.title}</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">{feature.description}</p>
          </div>
          {feature.ctaText && feature.ctaLink && (
            <Link
              href={feature.ctaLink}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-400 hover:text-violet-300 pt-2"
            >
              <span>{feature.ctaText}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * Rich Text Section
 */
export function RichTextSection({
  config: propConfig,
  section,
  isEditor = false,
}: {
  config?: RichTextConfig;
  section?: any;
  isEditor?: boolean;
}) {
  const config = propConfig || section?.richTextConfig || {
    heading: section?.title,
    contentMarkdown: section?.subtitle || "Platform overview and curriculum details.",
    align: "left" as const,
  };

  const alignMap: Record<string, string> = {
    left: "text-left",
    center: "text-center mx-auto",
    right: "text-right ml-auto",
  };
  const alignClass = alignMap[config.align || "left"] || alignMap.left;

  return (
    <div className={`max-w-3xl space-y-3 ${alignClass}`}>
      {config.eyebrow && (
        <p className="text-xs font-bold uppercase tracking-wider text-violet-400">
          {config.eyebrow}
        </p>
      )}
      {config.heading && (
        <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold text-zinc-100 tracking-tight">
          {config.heading}
        </h2>
      )}
      {config.contentMarkdown && (
        <div className="text-xs sm:text-sm text-zinc-400 leading-relaxed space-y-2 whitespace-pre-wrap">
          {config.contentMarkdown}
        </div>
      )}
    </div>
  );
}

/**
 * CTA Banner Section
 */
export function CtaBannerSection({
  config: propConfig,
  section,
  isEditor = false,
}: {
  config?: CtaBannerConfig;
  section?: any;
  isEditor?: boolean;
}) {
  const config = propConfig || section?.ctaBannerConfig || {
    badge: "GET STARTED",
    heading: section?.title || "Accelerate Your Engineering Career",
    description: section?.subtitle || "Join active students mastering production architecture and distributed systems.",
    primaryCtaText: "Explore Courses",
    primaryCtaLink: "/courses",
  };

  return (
    <div className="rounded-3xl bg-zinc-900/90 border border-zinc-800 p-8 sm:p-12 text-center max-w-4xl mx-auto space-y-4">
      {config.badge && (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-violet-950/80 border border-violet-800/60 text-violet-300">
          <Sparkles className="w-3.5 h-3.5" />
          <span>{config.badge}</span>
        </span>
      )}
      <h2 className="text-2xl sm:text-3xl font-extrabold text-zinc-100 tracking-tight">
        {config.heading || (config as any).title}
      </h2>
      {(config.description || (config as any).subtitle) && (
        <p className="text-xs sm:text-sm text-zinc-400 max-w-xl mx-auto leading-relaxed">
          {config.description || (config as any).subtitle}
        </p>
      )}
      <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
        {config.primaryCtaText && (
          <Link
            href={config.primaryCtaLink || "/courses"}
            className="px-6 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold text-xs transition-colors"
          >
            {config.primaryCtaText}
          </Link>
        )}
        {config.secondaryCtaText && (
          <Link
            href={config.secondaryCtaLink || "/subscribe"}
            className="px-6 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-medium text-xs border border-zinc-700 transition-colors"
          >
            {config.secondaryCtaText}
          </Link>
        )}
      </div>
    </div>
  );
}

/**
 * Announcement Banner Section
 */
export function AnnouncementSection({
  config: propConfig,
  section,
  isEditor = false,
}: {
  config?: AnnouncementConfig;
  section?: any;
  isEditor?: boolean;
}) {
  const [isDismissed, setIsDismissed] = useState(false);
  const config = propConfig || section?.announcementConfig || {
    message: section?.title || section?.subtitle || "New curriculums and labs released weekly.",
    isDismissible: true,
  };

  if (isDismissed) return null;

  return (
    <div className="rounded-xl bg-violet-950/40 border border-violet-800/40 p-3.5 flex items-center justify-between gap-3 text-xs text-zinc-200">
      <div className="flex items-center gap-2.5 min-w-0">
        <Sparkles className="w-4 h-4 text-violet-400 shrink-0" />
        <span className="truncate">{config.message}</span>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        {config.ctaText && config.ctaLink && (
          <Link
            href={config.ctaLink}
            className="font-semibold text-violet-400 hover:text-violet-300 underline underline-offset-2"
          >
            {config.ctaText}
          </Link>
        )}
        {config.isDismissible && (
          <button
            onClick={() => setIsDismissed(true)}
            className="p-1 hover:bg-violet-900/40 rounded text-zinc-400 hover:text-zinc-200 transition-colors"
            aria-label="Dismiss announcement"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Image Banner Section
 */
export function ImageBannerSection({
  config: propConfig,
  section,
  isEditor = false,
}: {
  config?: ImageBannerConfig;
  section?: any;
  isEditor?: boolean;
}) {
  const config = propConfig || section?.imageBannerConfig || {
    imageUrl: "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=1200&q=80",
    altText: section?.title || "Production Engineering",
    caption: section?.subtitle,
  };

  if (!config.imageUrl) return null;

  const aspectMap: Record<string, string> = {
    "16:9": "aspect-video",
    "21:9": "aspect-[21/9]",
    "4:3": "aspect-[4/3]",
    auto: "aspect-auto",
  };
  const aspectClass = aspectMap[config.aspectRatio || "16:9"] || aspectMap["16:9"];

  const content = (
    <div className={`relative w-full rounded-2xl overflow-hidden bg-zinc-950 border border-zinc-800/80 ${aspectClass}`}>
      <img src={config.imageUrl} alt={config.altText || "Banner"} className="w-full h-full object-cover" />
      {config.caption && (
        <div className="absolute bottom-0 inset-x-0 p-4 bg-gradient-to-t from-black/80 to-transparent text-xs text-zinc-300">
          {config.caption}
        </div>
      )}
    </div>
  );

  if (config.destinationUrl && !config.destinationUrl.toLowerCase().startsWith("javascript:")) {
    return (
      <Link href={config.destinationUrl} className="block group">
        {content}
      </Link>
    );
  }

  return content;
}

/**
 * Divider & Spacer Section
 */
export function DividerSpacerSection({
  config: propConfig,
  section,
  isEditor = false,
}: {
  config?: DividerSpacerConfig;
  section?: any;
  isEditor?: boolean;
}) {
  const config = propConfig || section?.dividerSpacerConfig || {
    type: "DIVIDER" as const,
    dividerStyle: "subtle" as const,
  };

  if (config?.type === "SPACER") {
    const heightMap: Record<string, string> = {
      xs: "h-4",
      sm: "h-8",
      md: "h-12",
      lg: "h-16",
      xl: "h-24",
    };
    const heightClass = heightMap[config.spacerHeight || "md"] || heightMap.md;

    return <div className={heightClass} aria-hidden="true" />;
  }

  const borderMap: Record<string, string> = {
    subtle: "border-zinc-800/60",
    standard: "border-zinc-700/80",
    accent: "border-violet-500/40",
  };
  const borderClass = borderMap[config?.dividerStyle || "subtle"] || borderMap.subtle;

  return <hr className={`my-6 border-t ${borderClass}`} />;
}
