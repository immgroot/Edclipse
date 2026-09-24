import React from "react";

export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse bg-zinc-800/60 rounded-md ${className}`}
    />
  );
}

export function CourseCardSkeleton() {
  return (
    <div className="bg-zinc-900 border border-zinc-800/80 rounded-xl overflow-hidden flex flex-col p-4 space-y-3">
      <Skeleton className="h-44 w-full rounded-lg" />
      <div className="space-y-2 pt-1">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-6 w-4/5" />
        <Skeleton className="h-3 w-3/5" />
      </div>
      <div className="pt-3 border-t border-zinc-800/60 space-y-2">
        <Skeleton className="h-2 w-full" />
        <div className="flex justify-between items-center pt-1">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-8 w-24 rounded-lg" />
        </div>
      </div>
    </div>
  );
}

export function DashboardHeroSkeleton() {
  return (
    <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row gap-6">
      <Skeleton className="h-48 md:w-80 rounded-xl shrink-0" />
      <div className="flex-1 space-y-3">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-3 w-full" />
        <div className="pt-4 flex gap-4">
          <Skeleton className="h-10 w-36 rounded-lg" />
        </div>
      </div>
    </div>
  );
}
