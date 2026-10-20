import React from "react";
import { Badge } from "./Badge";

export interface CourseCardBaseProps {
  title: string;
  thumbnailUrl?: string;
  instructorName?: string;
  category?: string;
  levelBadge?: string;
  membershipBadge?: "starter" | "core" | "plus" | "elite";
  duration?: string;
  lessonsCount?: number;
  rating?: number;
  ratingCount?: number;
  price?: React.ReactNode;
  actionSlot?: React.ReactNode;
  onClick?: () => void;
  className?: string;
  children?: React.ReactNode;
}

export const CourseCardBase: React.FC<CourseCardBaseProps> = ({
  title,
  thumbnailUrl,
  instructorName,
  category,
  levelBadge,
  membershipBadge,
  duration,
  lessonsCount,
  rating,
  ratingCount,
  price,
  actionSlot,
  onClick,
  className = "",
  children,
}) => {
  return (
    <div
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`group flex flex-col rounded-2xl bg-white dark:bg-[#181824] border border-stone-200/90 dark:border-[#2d2b42] overflow-hidden shadow-xs hover:border-violet-500/40 hover:shadow-lg transition-all duration-200 text-left ${
        onClick ? "cursor-pointer" : ""
      } ${className}`.trim()}
    >
      {/* 16:9 Thumbnail Frame */}
      <div className="relative aspect-video w-full bg-stone-100 dark:bg-zinc-900 overflow-hidden shrink-0">
        {thumbnailUrl ? (
          <img
            src={thumbnailUrl}
            alt={title}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-violet-600/20 to-purple-800/30 text-violet-600 dark:text-violet-400">
            <span className="text-2xl font-bold tracking-tight opacity-40">EDCLIPSE</span>
          </div>
        )}

        {/* Anchored Badges */}
        <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5 z-10">
          {category && (
            <Badge variant="neutral" size="sm" className="bg-black/60 text-white backdrop-blur-xs border-transparent font-medium">
              {category}
            </Badge>
          )}
          {membershipBadge && (
            <Badge variant={membershipBadge} size="sm">
              {membershipBadge.toUpperCase()}
            </Badge>
          )}
        </div>

        {levelBadge && (
          <div className="absolute top-2.5 right-2.5 z-10">
            <Badge variant="brand" size="sm" className="bg-black/60 text-violet-300 backdrop-blur-xs border-violet-500/30">
              {levelBadge}
            </Badge>
          </div>
        )}
      </div>

      {/* Course Info Content */}
      <div className="flex flex-col flex-1 p-4">
        {/* Title */}
        <h3 className="text-sm sm:text-base font-bold text-stone-900 dark:text-zinc-100 line-clamp-2 group-hover:text-violet-600 dark:group-hover:text-violet-400 transition-colors">
          {title}
        </h3>

        {/* Instructor */}
        {instructorName && (
          <p className="text-xs text-stone-500 dark:text-zinc-400 mt-1 line-clamp-1">
            {instructorName}
          </p>
        )}

        {/* Meta Chips */}
        {(duration || lessonsCount !== undefined || rating !== undefined) && (
          <div className="flex items-center gap-3 mt-3 text-xs text-stone-500 dark:text-zinc-400">
            {rating !== undefined && (
              <span className="flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                ★ {rating.toFixed(1)}
                {ratingCount !== undefined && (
                  <span className="text-stone-400 dark:text-zinc-500 font-normal">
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

        {/* Price & Action Row */}
        {(price || actionSlot) && (
          <div className="mt-auto pt-3 flex items-center justify-between gap-2 border-t border-stone-100 dark:border-white/5">
            <div className="min-w-0">{price}</div>
            {actionSlot && <div className="shrink-0">{actionSlot}</div>}
          </div>
        )}
      </div>
    </div>
  );
};
