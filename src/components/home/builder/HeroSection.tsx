"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Sparkles, ChevronLeft, ChevronRight, ArrowRight, Play } from "lucide-react";
import { HeroSectionConfig, HeroSlideConfig, HomepageSection } from "@/lib/homepage-builder-types";

interface HeroSectionProps {
  config?: HeroSectionConfig;
  section?: HomepageSection;
  user?: any;
  isEditor?: boolean;
}

export function HeroSection({ config: propConfig, section, isEditor = false }: HeroSectionProps) {
  const config = propConfig || section?.hero || section?.heroConfig;
  const slides = config?.slides || [];
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const currentSlide: HeroSlideConfig | undefined = slides[activeSlideIndex] || slides[0];

  useEffect(() => {
    if (slides.length <= 1 || isPaused || isEditor) return;
    const interval = config?.autoPlayIntervalMs || 6500;
    const timer = setInterval(() => {
      setActiveSlideIndex((prev) => (prev + 1) % slides.length);
    }, interval);
    return () => clearInterval(timer);
  }, [slides.length, isPaused, isEditor, config?.autoPlayIntervalMs]);

  if (!currentSlide) return null;

  const handleNext = () => setActiveSlideIndex((prev) => (prev + 1) % slides.length);
  const handlePrev = () => setActiveSlideIndex((prev) => (prev - 1 + slides.length) % slides.length);

  return (
    <div
      className="relative rounded-3xl overflow-hidden bg-zinc-950 border border-zinc-800/90 shadow-2xl transition-all"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {/* Background decoration */}
      <div className="absolute inset-0 bg-gradient-to-r from-violet-950/40 via-zinc-900/60 to-zinc-950/80 pointer-events-none" />
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-violet-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />

      {/* Slide Content */}
      <div className="relative z-10 px-6 sm:px-10 lg:px-16 py-12 sm:py-16 lg:py-20 max-w-4xl">
        {currentSlide.badge && (
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-violet-950/60 border border-violet-800/50 text-violet-300 mb-4 animate-fade-in">
            <Sparkles className="w-3.5 h-3.5 text-violet-400" />
            <span>{currentSlide.badge}</span>
          </div>
        )}

        <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold text-zinc-100 tracking-tight leading-tight sm:leading-tight animate-fade-in">
          {currentSlide.title}
        </h1>

        {currentSlide.subtitle && (
          <p className="mt-4 text-base sm:text-lg text-zinc-400 max-w-2xl leading-relaxed animate-fade-in">
            {currentSlide.subtitle}
          </p>
        )}

        {/* Buttons / CTAs */}
        <div className="mt-8 flex flex-wrap items-center gap-4 animate-fade-in">
          {currentSlide.primaryCtaText && (
            <Link
              href={currentSlide.primaryCtaLink || "#courses"}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold text-sm shadow-lg shadow-violet-600/20 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <span>{currentSlide.primaryCtaText}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          )}

          {currentSlide.secondaryCtaText && (
            <Link
              href={currentSlide.secondaryCtaLink || "/subscribe"}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-zinc-900/90 hover:bg-zinc-800/90 border border-zinc-700/80 text-zinc-200 hover:text-white font-semibold text-sm transition-all"
            >
              <Play className="w-3.5 h-3.5 text-violet-400" />
              <span>{currentSlide.secondaryCtaText}</span>
            </Link>
          )}
        </div>
      </div>

      {/* Carousel Controls (if multi-slide) */}
      {slides.length > 1 && (
        <div className="absolute bottom-6 right-6 z-20 flex items-center gap-3">
          <div className="flex items-center gap-1.5 mr-2">
            {slides.map((_, idx) => (
              <button
                key={idx}
                onClick={() => setActiveSlideIndex(idx)}
                className={`h-1.5 rounded-full transition-all ${
                  idx === activeSlideIndex
                    ? "w-6 bg-violet-500"
                    : "w-1.5 bg-zinc-700 hover:bg-zinc-500"
                }`}
                aria-label={`Go to slide ${idx + 1}`}
              />
            ))}
          </div>

          <button
            onClick={handlePrev}
            className="p-2 rounded-lg bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white transition-colors"
            aria-label="Previous slide"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={handleNext}
            className="p-2 rounded-lg bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white transition-colors"
            aria-label="Next slide"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
