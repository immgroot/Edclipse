import React, { useId } from "react";
import Link from "next/link";
import { Badge } from "./Badge";
import { HorizonESymbol } from "../brand/EdclipseLogo";

export interface CourseCardBaseProps {
  title: string;
  href?: string;
  onTitleClick?: () => void;
  thumbnailUrl?: string;
  instructorName?: string;
  category?: string;
  levelBadge?: string;
  membershipBadge?: "starter" | "core" | "plus" | "elite";
  accessMode?: "FREE" | "PAID" | "CREDIT_ONLY" | "PAID_OR_CREDITS" | "MEMBERSHIP_INCLUDED" | string;
  isEnrolled?: boolean;
  duration?: string;
  lessonsCount?: number;
  rating?: number;
  ratingCount?: number;
  price?: React.ReactNode;
  actionSlot?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}

export const CourseCardBase: React.FC<CourseCardBaseProps> = ({
  title,
  href,
  onTitleClick,
  thumbnailUrl,
  instructorName,
  category,
  levelBadge,
  membershipBadge,
  accessMode,
  isEnrolled,
  duration,
  lessonsCount,
  rating,
  ratingCount,
  price,
  actionSlot,
  className = "",
  children,
}) => {
  const cardInstanceId = useId();
  const patternId = `card-grid-${cardInstanceId.replace(/:/g, "")}`;

  // Branded fallback artwork with Horizon E signature horizon sweep and subtle tech grid
  const renderThumbnail = () => {
    if (thumbnailUrl) {
      return (
        <img
          src={thumbnailUrl}
          alt={title}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          loading="lazy"
        />
      );
    }

    return (
      <div className="relative w-full h-full flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-violet-950/30 via-[#12101e] to-zinc-950 dark:from-[#151226] dark:via-[#0e0c18] dark:to-[#09090d] text-violet-400">
        {/* Subtle geometric horizon grid */}
        <svg
          className="absolute inset-0 w-full h-full opacity-15 stroke-current"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id={patternId} width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" strokeWidth="0.5" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${patternId})`} />
        </svg>

        {/* Ambient horizon sweep glow */}
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-8 bg-gradient-to-r from-transparent via-violet-600/20 to-transparent blur-md pointer-events-none" />

        {/* Canonical Horizon E Brand Mark (Reused from Official Brand Baseline) */}
        <div className="relative z-10 flex flex-col items-center gap-1.5 opacity-80 group-hover:opacity-100 transition-opacity">
          <HorizonESymbol size={42} theme="auto" />
          <span className="text-[10px] font-mono font-bold tracking-widest text-violet-300 uppercase">
            EDCLIPSE ACADEMY
          </span>
        </div>
      </div>
    );
  };

  const isInteractiveTitle = Boolean(href || onTitleClick);

  return (
    <article
      className={`group flex flex-col rounded-2xl bg-white dark:bg-[#181824] border border-stone-200/90 dark:border-[#2d2b42] overflow-hidden shadow-xs hover:border-violet-500/40 hover:shadow-lg transition-all duration-200 text-left ${className}`.trim()}
    >
      {/* 16:9 Thumbnail Frame */}
      <div className="relative aspect-video w-full bg-stone-100 dark:bg-zinc-900 overflow-hidden shrink-0">
        {href ? (
          <Link
            href={href}
            aria-label={`View course: ${title}`}
            className="block w-full h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-inset"
          >
            {renderThumbnail()}
          </Link>
        ) : onTitleClick ? (
          <button
            type="button"
            aria-label={`View course: ${title}`}
            onClick={onTitleClick}
            className="block w-full h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-inset cursor-pointer"
          >
            {renderThumbnail()}
          </button>
        ) : (
          renderThumbnail()
        )}

        {/* Anchored Badges */}
        <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5 z-10 pointer-events-none">
          {category && (
            <Badge variant="overlay" size="sm">
              {category}
            </Badge>
          )}
          {accessMode && (
            accessMode === "CREDIT_ONLY" ? (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-violet-600 text-white shadow">1-CREDIT ONLY</span>
            ) : accessMode === "FREE" ? (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-emerald-600 text-white shadow">FREE</span>
            ) : accessMode === "PAID" ? (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-stone-700 text-white shadow">CASH ONLY</span>
            ) : accessMode === "MEMBERSHIP_INCLUDED" ? (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-violet-900/80 text-violet-200 backdrop-blur-md border border-violet-500/30">PASS INCLUDED</span>
            ) : accessMode === "PAID_OR_CREDITS" ? (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-black/60 text-white backdrop-blur-md border border-white/20">CREDIT / BUY</span>
            ) : null
          )}
          {membershipBadge && (
            <Badge variant={membershipBadge} size="sm">
              {membershipBadge.toUpperCase()}
            </Badge>
          )}
        </div>

        {isEnrolled ? (
          <div className="absolute top-2.5 right-2.5 z-10 pointer-events-none">
            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500 text-stone-950 shadow-md">Enrolled</span>
          </div>
        ) : levelBadge ? (
          <div className="absolute top-2.5 right-2.5 z-10 pointer-events-none">
            <Badge variant="overlay-brand" size="sm">
              {levelBadge}
            </Badge>
          </div>
        ) : null}
      </div>

      {/* Course Info Content */}
      <div className="flex flex-col flex-1 p-4">
        {/* Title (Accessible & Independent Interactive Control) */}
        <h3 className="text-sm sm:text-base font-bold text-stone-900 dark:text-zinc-100 line-clamp-2">
          {href ? (
            <Link
              href={href}
              className="hover:text-violet-600 dark:hover:text-violet-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 rounded-md transition-colors"
            >
              {title}
            </Link>
          ) : onTitleClick ? (
            <button
              type="button"
              onClick={onTitleClick}
              className="hover:text-violet-600 dark:hover:text-violet-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 rounded-md transition-colors text-left"
            >
              {title}
            </button>
          ) : (
            title
          )}
        </h3>

        {/* Instructor */}
        {instructorName && (
          <p className="text-xs text-stone-600 dark:text-zinc-400 mt-1 line-clamp-1">
            {instructorName}
          </p>
        )}

        {/* Meta Chips */}
        {(duration || lessonsCount !== undefined || rating !== undefined) && (
          <div className="flex items-center gap-3 mt-3 text-xs text-stone-600 dark:text-zinc-400">
            {rating !== undefined && (
              <span className="flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                ★ {rating.toFixed(1)}
                {ratingCount !== undefined && (
                  <span className="text-stone-500 dark:text-zinc-400 font-normal">
                    ({ratingCount})
                  </span>
                )}
              </span>
            )}
            {duration && <span>{duration}</span>}
            {lessonsCount !== undefined && <span>{lessonsCount} lessons</span>}
          </div>
        )}

        {children}

        {/* Price & Action Row (Independent Interactive Control) */}
        {(price || actionSlot) && (
          <div className="mt-auto pt-3 flex items-center justify-between gap-2 border-t border-stone-100 dark:border-white/5 relative z-10">
            <div className="min-w-0">{price}</div>
            {actionSlot && <div className="shrink-0">{actionSlot}</div>}
          </div>
        )}
      </div>
    </article>
  );
};
